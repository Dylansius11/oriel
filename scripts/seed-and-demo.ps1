<#
.SYNOPSIS
  Oriel Tier 0 Gate G2 seed & live testnet never-cut demo script (LB-22, LB-24).
  Seeds LP pool, liquidator, Alice's deterministic Oriel account, executes every
  never-cut beat including refusals and live @oriel/keeper foreclosure on Stellar
  Testnet, and writes deployments/testnet-demo-receipts.json.
#>
[CmdletBinding()]
param(
    [switch]$ResetReadyState = $true
)

$ErrorActionPreference = 'Stop'
$env:PATH = ($env:PATH -split ';' | Where-Object { $_ -notmatch 'TDM-GCC' }) -join ';'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ManifestPath = Join-Path $RepoRoot 'deployments\testnet.json'
$ReceiptsPath = Join-Path $RepoRoot 'deployments\testnet-demo-receipts.json'
$Cap71Exe = Join-Path $RepoRoot 'scripts\cap71-tool\target\release\cap71-tool.exe'
$KeeperEntry = Join-Path $RepoRoot 'services\keeper\dist\index.js'

if (-not (Test-Path $ManifestPath)) { throw "Missing $ManifestPath. Run scripts/deploy.ps1 first." }
if (-not (Test-Path $Cap71Exe)) { throw "Missing $Cap71Exe. Build scripts/cap71-tool first." }
if (-not (Test-Path $KeeperEntry)) { throw "Missing $KeeperEntry. Build services/keeper first." }

$manifest = Get-Content -Path $ManifestPath -Raw | ConvertFrom-Json
if ($manifest.network -ne 'testnet' -or $manifest.protocol -ne 30) {
    throw 'Refusing non-testnet manifest'
}

$RpcUrl = $manifest.rpcUrl
$Passphrase = $manifest.networkPassphrase
$ExplorerTxBase = 'https://stellar.expert/explorer/testnet/tx/'

$navFeedId = $manifest.contracts.'nav-feed'.contractId
$factoryId = $manifest.contracts.'oriel-factory'.contractId
$marketId = $manifest.contracts.'oriel-market'.contractId
$orshId = $manifest.assets.fundShare.contractId
$usdcId = $manifest.assets.usdc.contractId
$lookalikeId = $manifest.assets.lookalike.contractId

$roles = $manifest.roles
$fundAssetSpec = "ORSH:$($roles.issuer)"
$usdcAssetSpec = "USDC:$($roles.deployer)"
$lookalikeAssetSpec = "ORSH:$($roles.lookalikeIssuer)"

function Invoke-Rpc {
    param([string]$Method, [hashtable]$Params = @{})
    $body = @{ jsonrpc = '2.0'; id = 1; method = $Method; params = $Params } | ConvertTo-Json -Depth 10 -Compress
    $resp = Invoke-RestMethod -Method Post -Uri $RpcUrl -ContentType 'application/json' -Body $body
    if ($resp.error) { throw "RPC error on ${Method}: $($resp.error | ConvertTo-Json -Compress)" }
    return $resp.result
}

function Run-Stellar {
    param([string[]]$ArgsList, [switch]$AllowError)
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $output = & stellar @ArgsList 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prevPref
    $stdoutLines = @()
    $stderrLines = @()
    foreach ($line in $output) {
        if ($line -is [System.Management.Automation.ErrorRecord]) {
            $stderrLines += $line.ToString()
        } else {
            $stdoutLines += $line.ToString()
        }
    }
    $combined = ($stderrLines + $stdoutLines) -join "`n"
    if ($code -ne 0 -and -not $AllowError) {
        Write-Host "FAILED: stellar $($ArgsList -join ' ')" -ForegroundColor Red
        Write-Host $combined -ForegroundColor Yellow
        throw "stellar exited with code $code"
    }
    $txHash = $null
    if ($combined -match 'Signing transaction:\s*([0-9a-f]{64})') {
        $txHash = $Matches[1]
    }
    $ledger = $null
    $finalStatus = $null
    if ($txHash -and $code -eq 0) {
        for ($i = 0; $i -lt 12; $i++) {
            $tx = Invoke-Rpc -Method 'getTransaction' -Params @{ hash = $txHash }
            if ($tx.status -eq 'SUCCESS' -or $tx.status -eq 'FAILED') {
                $ledger = [int]$tx.ledger
                $finalStatus = $tx.status
                break
            }
            Start-Sleep -Milliseconds 1200
        }
    }
    return [pscustomobject]@{
        ExitCode = $code
        Stdout   = ($stdoutLines -join "`n").Trim()
        Stderr   = ($stderrLines -join "`n").Trim()
        Combined = $combined
        TxHash   = $txHash
        Ledger   = $ledger
        Status   = $finalStatus
    }
}

function Ensure-Trustline {
    param([string]$AssetSpec, [string]$HolderAlias)
    $res = Run-Stellar @('tx', 'new', 'change-trust', '--line', $AssetSpec, '--source', $HolderAlias, '--network', 'testnet') -AllowError
    if ($res.ExitCode -ne 0 -and $res.Combined -notmatch 'tx_already_exists|TRUSTLINE_ALREADY_EXISTS') {
        # change-trust is idempotent on Stellar; only throw on real error
        throw "change-trust failed for $HolderAlias ($AssetSpec): $($res.Combined)"
    }
}

function Invoke-Cap71 {
    param(
        [string]$Label,
        [string]$SourceAlias,
        [string]$AccountId,
        [string]$DelegateAlias,
        [string[]]$InvokeTail,
        [switch]$SubmitOnRefusal
    )
    # 1. Build unsigned tx XDR via stellar CLI (--build-only)
    $buildArgs = @('contract', 'invoke', '--source', $SourceAlias, '--network', 'testnet', '--build-only') + $InvokeTail
    $built = Run-Stellar $buildArgs
    $unsignedTx = $built.Stdout.Trim()

    # 2. Simulate in record mode to obtain SorobanAuthorizationEntry for AccountId
    $simRec = Invoke-Rpc -Method 'simulateTransaction' -Params @{
        transaction = $unsignedTx
        authMode    = 'record'
    }
    if ($simRec.error) {
        throw "CAP-71 record simulation failed for ${Label}: $($simRec.error)"
    }
    $recordedAuth = $simRec.results[0].auth[0]
    $latestLedger = [int]$simRec.latestLedger
    $expLedger = $latestLedger + 100

    # 3. Sign CAP-71 delegated auth entry using cap71-tool (secret passed via transient env var)
    $delegateSecret = (& stellar keys show $DelegateAlias).Trim()
    $sourceSecret = (& stellar keys show $SourceAlias).Trim()
    $env:CAP71_DELEGATE_SECRET = $delegateSecret
    $env:CAP71_SOURCE_SECRET = $sourceSecret
    try {
        $withAuthTx = (& $Cap71Exe attach-cap71 `
            --tx-xdr $unsignedTx `
            --recorded-auth-xdr $recordedAuth `
            --account-id $AccountId `
            --network-passphrase $Passphrase `
            --expiration-ledger "$expLedger" `
            --mode owner `
            --delegate-secret-env CAP71_DELEGATE_SECRET).Trim()
        if ($LASTEXITCODE -ne 0) { throw "cap71-tool attach-cap71 failed for $Label" }

        # 4. Simulate in enforce mode
        $simEnf = Invoke-Rpc -Method 'simulateTransaction' -Params @{
            transaction = $withAuthTx
            authMode    = 'enforce'
        }
        if ($simEnf.error) {
            $diagErrors = @()
            if ($simEnf.events -and $simEnf.events.Count -gt 0) {
                $evArr = @($simEnf.events)
                $decLines = & $Cap71Exe 'decode-diag' @evArr 2>$null
                foreach ($line in $decLines) {
                    if ($line -match 'Contract\((\d+)\)') { $diagErrors += "Contract(#$($Matches[1]))" }
                }
                $diagErrors = @($diagErrors | Select-Object -Unique)
            }
            $failedTxHash = $null
            $failedLedger = $null
            if ($SubmitOnRefusal) {
                # Attach recorded footprint + generous fee so transaction lands FAILED on testnet for on-chain proof
                $signedFail = (& $Cap71Exe assemble-sign `
                    --tx-xdr $withAuthTx `
                    --soroban-data-xdr $simRec.transactionData `
                    --min-resource-fee ([string]([int]$simRec.minResourceFee + 150000)) `
                    --network-passphrase $Passphrase `
                    --source-secret-env CAP71_SOURCE_SECRET).Trim()
                $sendFail = Invoke-Rpc -Method 'sendTransaction' -Params @{ transaction = $signedFail }
                if ($sendFail.hash) {
                    $failedTxHash = $sendFail.hash
                    for ($i = 0; $i -lt 12; $i++) {
                        $txr = Invoke-Rpc -Method 'getTransaction' -Params @{ hash = $failedTxHash }
                        if ($txr.status -eq 'FAILED' -or $txr.status -eq 'SUCCESS') {
                            $failedLedger = [int]$txr.ledger
                            break
                        }
                        Start-Sleep -Milliseconds 1200
                    }
                }
            }
            return [pscustomobject]@{
                Landed       = $false
                Status       = 'REFUSED'
                Error        = $simEnf.error
                DiagErrors   = $diagErrors
                TxHash       = $failedTxHash
                Ledger       = $failedLedger
                ReturnValue  = $null
            }
        }

        # 5. Apply simulated resources, sign outer envelope, send and await terminal status
        $signedTx = (& $Cap71Exe assemble-sign `
            --tx-xdr $withAuthTx `
            --soroban-data-xdr $simEnf.transactionData `
            --min-resource-fee ([string]$simEnf.minResourceFee) `
            --network-passphrase $Passphrase `
            --source-secret-env CAP71_SOURCE_SECRET).Trim()
        if ($LASTEXITCODE -ne 0) { throw "cap71-tool assemble-sign failed for $Label" }

        $sent = Invoke-Rpc -Method 'sendTransaction' -Params @{ transaction = $signedTx }
        if ($sent.status -eq 'ERROR') {
            throw "sendTransaction ERROR on ${Label}: $($sent | ConvertTo-Json -Compress)"
        }
        $txHash = $sent.hash
        for ($i = 0; $i -lt 15; $i++) {
            $txr = Invoke-Rpc -Method 'getTransaction' -Params @{ hash = $txHash }
            if ($txr.status -eq 'SUCCESS') {
                return [pscustomobject]@{
                    Landed      = $true
                    Status      = 'SUCCESS'
                    TxHash      = $txHash
                    Ledger      = [int]$txr.ledger
                    ReturnValue = $txr.resultMetaXdr
                }
            }
            if ($txr.status -eq 'FAILED') {
                throw "CAP-71 tx $txHash FAILED on ledger $($txr.ledger) for $Label"
            }
            Start-Sleep -Milliseconds 1200
        }
        throw "Timed out awaiting CAP-71 tx $txHash for $Label"
    } finally {
        Remove-Item Env:CAP71_DELEGATE_SECRET -ErrorAction SilentlyContinue
        Remove-Item Env:CAP71_SOURCE_SECRET -ErrorAction SilentlyContinue
    }
}

$beats = New-Object System.Collections.ArrayList
function Add-Beat {
    param(
        [string]$Id,
        [string]$Action,
        [string]$Screen,
        [string]$Feature,
        [string]$Mode,
        [string]$Stage,
        [string]$Outcome,
        [string[]]$SimulatedInputs,
        [string]$RefusalName = $null,
        [string]$TxHash = $null,
        [Nullable[int]]$Ledger = $null,
        [hashtable]$Values = @{}
    )
    $entry = [ordered]@{
        beatId          = $Id
        action          = $Action
        screen          = $Screen
        feature         = $Feature
        mode            = $Mode
        stage           = $Stage
        outcome         = $Outcome
        simulatedInputs = $SimulatedInputs
        refusalName     = $RefusalName
        txHash          = $TxHash
        ledger          = $Ledger
        explorerUrl     = if ($TxHash) { "$ExplorerTxBase$TxHash" } else { $null }
        values          = $Values
    }
    [void]$beats.Add($entry)
}

Write-Host '=== [1/11] Establish Trustlines & Seed Balances ===' -ForegroundColor Cyan
Ensure-Trustline -AssetSpec $usdcAssetSpec -HolderAlias 'lp'
Ensure-Trustline -AssetSpec $usdcAssetSpec -HolderAlias 'liquidator'
Ensure-Trustline -AssetSpec $usdcAssetSpec -HolderAlias 'alice'
Ensure-Trustline -AssetSpec $fundAssetSpec -HolderAlias 'liquidator'
Ensure-Trustline -AssetSpec $fundAssetSpec -HolderAlias 'alice'
Ensure-Trustline -AssetSpec $lookalikeAssetSpec -HolderAlias 'alice'

# Authorize liquidator & alice on canonical ORSH SAC
Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $roles.liquidator, '--authorize', 'true') | Out-Null
Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $roles.alice, '--authorize', 'true') | Out-Null

# Mint 2,000,000 USDC to lp and 1,500,000 USDC to liquidator
Run-Stellar @('contract', 'invoke', '--id', $usdcId, '--source', 'deployer', '--network', 'testnet', '--', 'mint', '--to', $roles.lp, '--amount', '20000000000000') | Out-Null
Run-Stellar @('contract', 'invoke', '--id', $usdcId, '--source', 'deployer', '--network', 'testnet', '--', 'mint', '--to', $roles.liquidator, '--amount', '15000000000000') | Out-Null
# Mint 100,000 lookalike ORSH to alice for negative issuer-pinning control
Run-Stellar @('contract', 'invoke', '--id', $lookalikeId, '--source', 'lookalike-issuer', '--network', 'testnet', '--', 'mint', '--to', $roles.alice, '--amount', '1000000000000') | Out-Null
Write-Host '  Trustlines, issuer auth, and initial USDC/lookalike balances funded.'

Write-Host '=== [2/11] Beat 1: LP Deposit 2,000,000 USDC ===' -ForegroundColor Cyan
$lpDep = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'lp', '--network', 'testnet', '--', 'deposit', '--lp', $roles.lp, '--amount', '20000000000000', '--min_shares', '1')
$poolAfterDep = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'lp', '--network', 'testnet', '--send=no', '--', 'pool_state')).Stdout | ConvertFrom-Json
Write-Host "  LP deposit OK: tx=$($lpDep.TxHash) ledger=$($lpDep.Ledger) cash=$($poolAfterDep.cash)"
Add-Beat -Id 'B01' -Action 'lp_deposit' -Screen 'SC-05' -Feature 'F6' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_usdc_sac') -TxHash $lpDep.TxHash -Ledger $lpDep.Ledger `
    -Values @{ amount = '20000000000000'; lpShares = $lpDep.Stdout.Trim('"'); poolCash = [string]$poolAfterDep.cash }

Write-Host '=== [3/11] Beat 2: Pre-Authorize, Deploy Oriel Account & Move-In 1,200,000 ORSH ===' -ForegroundColor Cyan
$aliceOriel = (Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'address_of', '--owner', $roles.alice)).Stdout.Trim('"')
Write-Host "  Predicted Alice Oriel account: $aliceOriel"

$preAuth = Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $aliceOriel, '--authorize', 'true')
Write-Host "  Issuer pre-authorized $aliceOriel BEFORE deploy: tx=$($preAuth.TxHash) ledger=$($preAuth.Ledger)"

$depAcct = Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'alice', '--network', 'testnet', '--', 'get_or_deploy', '--owner', $roles.alice)
$deployedOriel = $depAcct.Stdout.Trim('"')
if ($deployedOriel -ne $aliceOriel) { throw "Account mismatch: predicted=$aliceOriel deployed=$deployedOriel" }
Write-Host "  OrielAccount deployed: $deployedOriel tx=$($depAcct.TxHash) ledger=$($depAcct.Ledger)"

Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'mint', '--to', $roles.alice, '--amount', '12000000000000') | Out-Null
$moveIn = Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--', 'transfer', '--from', $roles.alice, '--to', $aliceOriel, '--amount', '12000000000000')
$balIn = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Write-Host "  Move-in 1,200,000 ORSH OK: tx=$($moveIn.TxHash) ledger=$($moveIn.Ledger) balance=$balIn"

Add-Beat -Id 'B02a' -Action 'preauthorize_oriel_account' -Screen 'SC-01' -Feature 'F2' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share', 'simulated_issuer') -TxHash $preAuth.TxHash -Ledger $preAuth.Ledger `
    -Values @{ account = $aliceOriel; preDeployAuthorized = 'true' }
Add-Beat -Id 'B02b' -Action 'deploy_oriel_account' -Screen 'SC-01' -Feature 'F2' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @() -TxHash $depAcct.TxHash -Ledger $depAcct.Ledger `
    -Values @{ owner = $roles.alice; account = $deployedOriel; matchesPredicted = 'true' }
Add-Beat -Id 'B02c' -Action 'move_in_fund_shares' -Screen 'SC-01' -Feature 'F3' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share') -TxHash $moveIn.TxHash -Ledger $moveIn.Ledger `
    -Values @{ from = $roles.alice; to = $aliceOriel; amount = '12000000000000'; balanceAfter = $balIn }

Write-Host '=== [4/11] Beat 3: Lookalike Token Refusal (UnknownIssuer #300) ===' -ForegroundColor Cyan
$lookQuote = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'quote_loan', '--asset', $lookalikeId, '--shares', '1000000000000', '--draw', '500000000000')).Stdout | ConvertFrom-Json
if ([int]$lookQuote.refusal -ne 300) { throw "Expected refusal 300 (UnknownIssuer), got $($lookQuote | ConvertTo-Json -Compress)" }
Write-Host "  Lookalike ORSH refused in quote_loan: refusal=$($lookQuote.refusal) (UnknownIssuer)"
Add-Beat -Id 'B03' -Action 'quote_lookalike_refusal' -Screen 'SC-02' -Feature 'F4' -Mode 'testnet' -Stage 'simulation' -Outcome 'REFUSED' `
    -SimulatedInputs @('simulated_lookalike_token') -RefusalName 'UnknownIssuer' `
    -Values @{ lookalikeAsset = $lookalikeId; code = 'ORSH'; issuer = $roles.lookalikeIssuer; refusalCode = '300' }

Write-Host '=== [5/11] Beat 4: Open Loan (1,200,000 ORSH -> 1,000,000 USDC) via CAP-71 ===' -ForegroundColor Cyan
$openRes = Invoke-Cap71 -Label 'open_loan' -SourceAlias 'alice' -AccountId $aliceOriel -DelegateAlias 'alice' `
    -InvokeTail @('--id', $marketId, '--', 'open_loan', '--account', $aliceOriel, '--asset', $orshId, '--pledge', '12000000000000', '--draw', '10000000000000')
$loanId = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'active_loan', '--account', $aliceOriel)).Stdout.Trim()
$healthOpen = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'health', '--loan_id', $loanId)).Stdout | ConvertFrom-Json
$usdcDrawn = (Run-Stellar @('contract', 'invoke', '--id', $usdcId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Write-Host "  Loan #$loanId opened: tx=$($openRes.TxHash) ledger=$($openRes.Ledger) debt=$($healthOpen.debt) ltv_bps=$($healthOpen.ltv_bps) usdc=$usdcDrawn"
Add-Beat -Id 'B04' -Action 'open_loan' -Screen 'SC-02' -Feature 'F7' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share', 'simulated_usdc_sac', 'simulated_nav') -TxHash $openRes.TxHash -Ledger $openRes.Ledger `
    -Values @{ loanId = $loanId; pledged = '12000000000000'; draw = '10000000000000'; debt = [string]$healthOpen.debt; ltvBps = [string]$healthOpen.ltv_bps; accountUsdc = $usdcDrawn }

Write-Host '=== [6/11] Beat 5: Pledged Transfer Refusal (LienActive #100) ===' -ForegroundColor Cyan
$lienRefusal = Invoke-Cap71 -Label 'pledged_transfer_refusal' -SourceAlias 'alice' -AccountId $aliceOriel -DelegateAlias 'alice' -SubmitOnRefusal `
    -InvokeTail @('--id', $orshId, '--', 'transfer', '--from', $aliceOriel, '--to', $roles.alice, '--amount', '1000000000000')
if ($lienRefusal.Landed -or ($lienRefusal.DiagErrors -notcontains 'Contract(#100)')) {
    throw "Expected LienActive (#100) refusal, got $($lienRefusal | ConvertTo-Json -Compress)"
}
$balAfterRef = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Write-Host "  Pledged transfer REFUSED with Contract(#100) LienActive | failedTx=$($lienRefusal.TxHash) ledger=$($lienRefusal.Ledger) balanceUnchanged=$balAfterRef"
Add-Beat -Id 'B05' -Action 'try_move_pledged_shares' -Screen 'SC-03' -Feature 'F1' -Mode 'testnet' -Stage $(if ($lienRefusal.TxHash) { 'landed_failed' } else { 'simulation' }) -Outcome 'REFUSED' `
    -SimulatedInputs @('simulated_fund_share') -RefusalName 'LienActive' -TxHash $lienRefusal.TxHash -Ledger $lienRefusal.Ledger `
    -Values @{ attemptedAmount = '1000000000000'; refusalCode = '100'; balanceAfter = $balAfterRef }

Write-Host '=== [7/11] Beat 6: Issuer NAV Mark-Down 1 (1.0000 -> 0.9550) ===' -ForegroundColor Cyan
$nav1 = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--', 'set_nav', '--publisher', $roles.issuer, '--asset', $orshId, '--price', '9550000', '--override_step', 'false')
$healthAtRisk = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'health', '--loan_id', $loanId)).Stdout | ConvertFrom-Json
Write-Host "  NAV marked 0.9550: tx=$($nav1.TxHash) ledger=$($nav1.Ledger) state=$($healthAtRisk.state) ltv_bps=$($healthAtRisk.ltv_bps)"
Add-Beat -Id 'B06' -Action 'mark_nav_warning' -Screen 'SC-07' -Feature 'F5' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_nav', 'simulated_issuer') -TxHash $nav1.TxHash -Ledger $nav1.Ledger `
    -Values @{ price = '9550000'; overrideStep = 'false'; loanState = [string]$healthAtRisk.state; ltvBps = [string]$healthAtRisk.ltv_bps }

Write-Host '=== [8/11] Beat 7: Unapproved Stress Step Refusal (StepTooLarge #401) ===' -ForegroundColor Cyan
$stepRef = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--send=no', '--', 'set_nav', '--publisher', $roles.issuer, '--asset', $orshId, '--price', '9000000', '--override_step', 'false') -AllowError
if ($stepRef.ExitCode -eq 0 -or $stepRef.Combined -notmatch '#401') {
    throw "Expected StepTooLarge (#401), got: $($stepRef.Combined)"
}
Write-Host '  0.9550 -> 0.9000 without override refused: Contract(#401) StepTooLarge'
Add-Beat -Id 'B07' -Action 'mark_nav_step_refusal' -Screen 'SC-07' -Feature 'F5' -Mode 'testnet' -Stage 'simulation' -Outcome 'REFUSED' `
    -SimulatedInputs @('simulated_nav', 'simulated_issuer') -RefusalName 'StepTooLarge' `
    -Values @{ attemptedPrice = '9000000'; overrideStep = 'false'; refusalCode = '401' }

Write-Host '=== [9/11] Beat 8: Authorized Stress Mark-Down 2 (0.9550 -> 0.9000, override=true) ===' -ForegroundColor Cyan
$nav2 = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--', 'set_nav', '--publisher', $roles.issuer, '--asset', $orshId, '--price', '9000000', '--override_step', 'true')
$healthForeclosable = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'health', '--loan_id', $loanId)).Stdout | ConvertFrom-Json
Write-Host "  NAV marked 0.9000 (override): tx=$($nav2.TxHash) ledger=$($nav2.Ledger) state=$($healthForeclosable.state) ltv_bps=$($healthForeclosable.ltv_bps)"
Add-Beat -Id 'B08' -Action 'mark_nav_stress_override' -Screen 'SC-07' -Feature 'F5' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_nav', 'simulated_issuer') -TxHash $nav2.TxHash -Ledger $nav2.Ledger `
    -Values @{ price = '9000000'; overrideStep = 'true'; loanState = [string]$healthForeclosable.state; ltvBps = [string]$healthForeclosable.ltv_bps }

Write-Host '=== [10/11] Beat 9: @oriel/keeper Inspection + Live Foreclosure (LB-24) ===' -ForegroundColor Cyan
# 9a. No-secret read-only inspection run
Remove-Item Env:ORIEL_KEEPER_SECRET -ErrorAction SilentlyContinue
Remove-Item Env:ORIEL_LIQUIDATOR_SECRET -ErrorAction SilentlyContinue
$env:ORIEL_NETWORK = 'testnet'
$inspectOut = (& node $KeeperEntry --once) -join "`n"
Write-Host "  Keeper inspect (no secrets): $inspectOut"

# 9b. Live keeper execution run (keeper pays fee, liquidator signs USDC payment auth)
$env:ORIEL_DEMO_MODE = '1'
$env:ORIEL_KEEPER_SECRET = (& stellar keys show keeper).Trim()
$env:ORIEL_LIQUIDATOR_SECRET = (& stellar keys show liquidator).Trim()
try {
    $keeperExecOut = (& node $KeeperEntry --once --execute) -join "`n"
    $kCode = $LASTEXITCODE
} finally {
    Remove-Item Env:ORIEL_KEEPER_SECRET -ErrorAction SilentlyContinue
    Remove-Item Env:ORIEL_LIQUIDATOR_SECRET -ErrorAction SilentlyContinue
}
if ($kCode -ne 0) { throw "Keeper live execution failed (exit=$kCode): $keeperExecOut" }
Write-Host "  Keeper execute: $keeperExecOut"
$keeperJson = ($keeperExecOut -split "`n" | Where-Object { $_ -match '"action":"foreclose"' } | Select-Object -First 1) | ConvertFrom-Json
if ($keeperJson.status -ne 'SUCCESS' -or -not $keeperJson.txHash) {
    throw "Keeper foreclosure did not succeed: $keeperExecOut"
}

$lienAfterForeclose = (Run-Stellar @('contract', 'invoke', '--id', $aliceOriel, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'liens', '--asset', $orshId)).Stdout.Trim()
$residualBal = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
$liqOrshBal = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'liquidator', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $roles.liquidator)).Stdout.Trim('"')
Write-Host "  Foreclosure verified: tx=$($keeperJson.txHash) ledger=$($keeperJson.ledger) sold=$($keeperJson.receipt.shares_sold) residual=$residualBal lien=$lienAfterForeclose"

Add-Beat -Id 'B09' -Action 'keeper_foreclose' -Screen 'SC-06' -Feature 'F8' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share', 'simulated_usdc_sac', 'simulated_nav', 'simulated_liquidator') `
    -TxHash $keeperJson.txHash -Ledger ([int]$keeperJson.ledger) `
    -Values @{
        loanId           = $loanId
        sharesSold       = [string]$keeperJson.receipt.shares_sold
        sharesUnsold     = [string]$keeperJson.receipt.shares_unsold
        proceeds         = [string]$keeperJson.receipt.proceeds
        feeCollected     = [string]$keeperJson.receipt.fee_collected
        badDebt          = [string]$keeperJson.receipt.bad_debt
        residualBalance  = $residualBal
        liquidatorShares = $liqOrshBal
        lienCleared      = [string]($lienAfterForeclose -eq 'null')
    }

Write-Host '=== [11/11] Beat 10: Post-Foreclosure Move-Out of Residual Shares ===' -ForegroundColor Cyan
$moveOutAmt = $residualBal
$moveOutRes = Invoke-Cap71 -Label 'post_foreclose_move_out' -SourceAlias 'alice' -AccountId $aliceOriel -DelegateAlias 'alice' `
    -InvokeTail @('--id', $orshId, '--', 'transfer', '--from', $aliceOriel, '--to', $roles.alice, '--amount', $moveOutAmt)
$finalOrielBal = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Write-Host "  Post-foreclosure move-out OK: tx=$($moveOutRes.TxHash) ledger=$($moveOutRes.Ledger) moved=$moveOutAmt orielBalAfter=$finalOrielBal"
Add-Beat -Id 'B10' -Action 'move_out_residual_shares' -Screen 'SC-03' -Feature 'F3' -Mode 'testnet' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share') -TxHash $moveOutRes.TxHash -Ledger $moveOutRes.Ledger `
    -Values @{ amount = $moveOutAmt; to = $roles.alice; accountBalanceAfter = $finalOrielBal }

if ($ResetReadyState) {
    Write-Host '=== Restoring Ready Testnet State for Live UI Wiring ===' -ForegroundColor Cyan
    Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--', 'set_nav', '--publisher', $roles.issuer, '--asset', $orshId, '--price', '10000000', '--override_step', 'true') | Out-Null
    Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'mint', '--to', $roles.alice, '--amount', '12000000000000') | Out-Null
    Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--', 'transfer', '--from', $roles.alice, '--to', $aliceOriel, '--amount', '12000000000000') | Out-Null
    Write-Host '  NAV reset to 1.0000000 and Alice Oriel account restocked with 1,200,000 ORSH.'
}

$receiptsDoc = [ordered]@{
    schemaVersion         = '1.0.0'
    runId                 = "g2-tier0-$((Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss'))"
    network               = 'testnet'
    deploymentFingerprint = "$($manifest.bindingRevision):$($marketId.Substring(0,8))"
    capturedAt            = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    marketContractId      = $marketId
    factoryContractId     = $factoryId
    navFeedContractId     = $navFeedId
    aliceOrielAccount     = $aliceOriel
    beats                 = $beats
}

$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($ReceiptsPath, ($receiptsDoc | ConvertTo-Json -Depth 12) + "`n", $utf8NoBom)
Write-Host "Wrote $ReceiptsPath" -ForegroundColor Green
Write-Host '=== Full Tier 0 Live Testnet Never-Cut Smoke & Proof Complete ===' -ForegroundColor Green
