<#
.SYNOPSIS
  Oriel Tier 1 + Plan B `owner_call` single clean testnet redeploy, binding generation,
  live `owner_call` never-cut proof, `LienActive #100` raw simulation capture,
  founder Dylan account deploy/funding, and open Loan #2 + Loan #3 setup (LB-35).

.NOTES
  Writes:
    - deployments/testnet-owner-call.json         (full v1.0.0 schema manifest, ready to promote to testnet.json with LD-15)
    - deployments/testnet-owner-call-receipts.json (full never-cut receipts via ordinary signTransaction `owner_call` + NAV ledger timestamps)
    - deployments/owner-call-lien-active-simulation.json (raw read-only simulateTransaction JSON for LienActive #100 via owner_call)
    - packages/contracts-client/*                 (regenerated TypeScript bindings with OwnerCall ABI)
  Leaves deployments/testnet.json intact until LD-15 updates packages/sdk/src/fixtures.ts.
#>
[CmdletBinding()]
param(
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$env:PATH = ($env:PATH -split ';' | Where-Object { $_ -notmatch 'TDM-GCC' }) -join ';'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ContractsDir = Join-Path $RepoRoot 'contracts'
$WasmDir = Join-Path $ContractsDir 'target\wasm32v1-none\release'
$DeploymentsDir = Join-Path $RepoRoot 'deployments'
$BindingsRoot = Join-Path $RepoRoot 'packages\contracts-client'
$RpcUrl = 'https://soroban-testnet.stellar.org'
$HorizonUrl = 'https://horizon-testnet.stellar.org'
$ExpectedPassphrase = 'Test SDF Network ; September 2015'
$ExplorerTxBase = 'https://stellar.expert/explorer/testnet/tx/'
$FounderDylanG = 'GASDAWYOEX7GEHNCJQWUB5WSM4ASTHCDTWZAM72PIN6U7YN5QHKCRSOL'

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
    $createdAt = $null
    if ($txHash -and $code -eq 0) {
        for ($i = 0; $i -lt 15; $i++) {
            $tx = Invoke-Rpc -Method 'getTransaction' -Params @{ hash = $txHash }
            if ($tx.status -eq 'SUCCESS') {
                $ledger = [int]$tx.ledger
                $createdAt = [string]$tx.createdAt
                break
            }
            if ($tx.status -eq 'FAILED') {
                throw "Transaction $txHash FAILED on ledger $($tx.ledger)"
            }
            Start-Sleep -Milliseconds 1200
        }
    }
    return [pscustomobject]@{
        ExitCode  = $code
        Stdout    = ($stdoutLines -join "`n").Trim()
        Stderr    = ($stderrLines -join "`n").Trim()
        Combined  = $combined
        TxHash    = $txHash
        Ledger    = $ledger
        CreatedAt = $createdAt
    }
}

function Esc-JsonArg {
    param([object]$Obj)
    $raw = $Obj | ConvertTo-Json -Depth 10 -Compress
    return $raw.Replace('"', '\"')
}

function Ensure-Trustline {
    param([string]$AssetSpec, [string]$HolderAlias)
    $res = Run-Stellar @('tx', 'new', 'change-trust', '--line', $AssetSpec, '--source', $HolderAlias, '--network', 'testnet') -AllowError
    if ($res.ExitCode -ne 0 -and $res.Combined -notmatch 'tx_already_exists|TRUSTLINE_ALREADY_EXISTS') {
        throw "change-trust failed for $HolderAlias ($AssetSpec): $($res.Combined)"
    }
}

Write-Host '=== [1/9] Preflight Testnet RPC & Identities ===' -ForegroundColor Cyan
$health = Invoke-Rpc -Method 'getHealth'
$net = Invoke-Rpc -Method 'getNetwork'
if ($health.status -ne 'healthy' -or $net.passphrase -ne $ExpectedPassphrase -or [int]$net.protocolVersion -ne 30) {
    throw "Testnet preflight failed"
}

$roles = [ordered]@{}
foreach ($alias in @('deployer', 'issuer', 'alice', 'bob', 'lp', 'liquidator', 'keeper', 'lookalike-issuer')) {
    $roles[$alias] = (Run-Stellar @('keys', 'public-key', $alias)).Stdout.Trim()
}
$issuerAcct = Invoke-RestMethod -Uri "$HorizonUrl/accounts/$($roles['issuer'])"
Write-Host "  RPC healthy (protocol 30, ledger $($health.latestLedger)) | 8 identities loaded"

if (-not $SkipBuild) {
    Push-Location $ContractsDir
    try {
        & stellar contract build
        if ($LASTEXITCODE -ne 0) { throw "stellar contract build failed" }
    } finally { Pop-Location }
}

$wasmFiles = @{
    'nav-feed'      = Join-Path $WasmDir 'nav_feed.wasm'
    'oriel-account' = Join-Path $WasmDir 'oriel_account.wasm'
    'oriel-factory' = Join-Path $WasmDir 'oriel_factory.wasm'
    'oriel-market'  = Join-Path $WasmDir 'oriel_market.wasm'
    'safe-strategy' = Join-Path $WasmDir 'safe_strategy.wasm'
}
$localWasmSha = @{}
foreach ($k in $wasmFiles.Keys) {
    if (-not (Test-Path $wasmFiles[$k])) { throw "Missing WASM: $($wasmFiles[$k])" }
    $localWasmSha[$k] = (Get-FileHash $wasmFiles[$k] -Algorithm SHA256).Hash.ToLower()
}

Write-Host '=== [2/9] Resolve Existing Regulated SAC Assets ===' -ForegroundColor Cyan
$orshId = (Run-Stellar @('contract', 'asset', 'id', '--asset', "ORSH:$($roles['issuer'])", '--network', 'testnet')).Stdout.Trim()
$usdcId = (Run-Stellar @('contract', 'asset', 'id', '--asset', "USDC:$($roles['deployer'])", '--network', 'testnet')).Stdout.Trim()
$lookalikeId = (Run-Stellar @('contract', 'asset', 'id', '--asset', "ORSH:$($roles['lookalike-issuer'])", '--network', 'testnet')).Stdout.Trim()
Write-Host "  ORSH=$orshId | USDC=$usdcId | Lookalike=$lookalikeId"

Write-Host '=== [3/9] Upload Account WASM (v0.3 Tier 1 + owner_call) & Deploy Contracts ===' -ForegroundColor Cyan
$uploadAcct = Run-Stellar @('contract', 'upload', '--wasm', $wasmFiles['oriel-account'], '--source', 'deployer', '--network', 'testnet')
$accountWasmHash = $uploadAcct.Stdout.Trim()
Write-Host "  oriel-account WASM uploaded: $accountWasmHash"

$depFeed = Run-Stellar @('contract', 'deploy', '--wasm', $wasmFiles['nav-feed'], '--source', 'deployer', '--network', 'testnet', '--', '--admin', $roles['deployer'])
$navFeedId = $depFeed.Stdout.Trim()
Write-Host "  nav-feed: $navFeedId"

$depFactory = Run-Stellar @(
    'contract', 'deploy', '--wasm', $wasmFiles['oriel-factory'], '--source', 'deployer', '--network', 'testnet',
    '--', '--admin', $roles['deployer'], '--account_wasm_hash', $accountWasmHash, '--stablecoin', $usdcId
)
$factoryId = $depFactory.Stdout.Trim()
Write-Host "  oriel-factory: $factoryId"

$marketInitObj = [ordered]@{
    admin      = $roles['deployer']
    factory    = $factoryId
    stablecoin = $usdcId
    collateral = $orshId
    issuer     = $roles['issuer']
    asset_code = 'ORSH'
}
$paramsObj = [ordered]@{
    origination_bps = 25
    reserve_bps     = 1000
    base_bps        = 200
    slope1_bps      = 600
    kink_bps        = 8000
    slope2_bps      = 6000
}
$depMarket = Run-Stellar @(
    'contract', 'deploy', '--wasm', $wasmFiles['oriel-market'], '--source', 'deployer', '--network', 'testnet',
    '--', '--init', (Esc-JsonArg $marketInitObj), '--params', (Esc-JsonArg $paramsObj)
)
$marketId = $depMarket.Stdout.Trim()
Write-Host "  oriel-market: $marketId"

$stratInitObj = [ordered]@{
    market     = $marketId
    stablecoin = $usdcId
    fixed_bps  = 500
    simulated  = $true
}
$depStrat = Run-Stellar @(
    'contract', 'deploy', '--wasm', $wasmFiles['safe-strategy'], '--source', 'deployer', '--network', 'testnet',
    '--', '--init', (Esc-JsonArg $stratInitObj)
)
$strategyId = $depStrat.Stdout.Trim()
Write-Host "  safe-strategy: $strategyId"

Write-Host '=== [4/9] Wire Factory, NAV Feed, Asset Registry, Liquidator & Strategy ===' -ForegroundColor Cyan
$bindRes = Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'deployer', '--network', 'testnet', '--', 'bind_market', '--admin', $roles['deployer'], '--market', $marketId)
$pubRes = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'deployer', '--network', 'testnet', '--', 'set_publisher', '--admin', $roles['deployer'], '--asset', $orshId, '--publisher', $roles['issuer'], '--step_bps', '500')
$navInitRes = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--', 'set_nav', '--publisher', $roles['issuer'], '--asset', $orshId, '--price', '10000000', '--override_step', 'false')

$assetCfgObj = [ordered]@{
    token               = $orshId
    issuer              = $roles['issuer']
    nav_feed            = $navFeedId
    code                = 'ORSH'
    decimals            = 7
    max_ltv_bps         = 8500
    warning_bps         = 8700
    liquidation_bps     = 9000
    discount_bps        = 300
    foreclosure_fee_bps = 100
    max_age_secs        = 259200
    enabled             = $true
}
$setAssetRes = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet', '--', 'set_asset', '--admin', $roles['deployer'], '--config', (Esc-JsonArg $assetCfgObj))
$setLiqRes = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet', '--', 'set_liquidator', '--admin', $roles['deployer'], '--liquidator', $roles['liquidator'], '--allowed', 'true')
$setStratRes = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet', '--', 'set_strategy', '--admin', $roles['deployer'], '--strategy', $strategyId, '--allowed', 'true')
Write-Host "  All roles & safe-strategy wired."

Write-Host '=== [5/9] Regenerate TypeScript Bindings (packages/contracts-client/) ===' -ForegroundColor Cyan
$bindingTargets = @(
    @{ Name = 'nav-feed';      Args = @('--network', 'testnet', '--contract-id', $navFeedId) },
    @{ Name = 'oriel-factory'; Args = @('--network', 'testnet', '--contract-id', $factoryId) },
    @{ Name = 'oriel-market';  Args = @('--network', 'testnet', '--contract-id', $marketId) },
    @{ Name = 'oriel-account'; Args = @('--wasm', $wasmFiles['oriel-account']) }
)
foreach ($bt in $bindingTargets) {
    $outDir = Join-Path $BindingsRoot $bt.Name
    Write-Host "  Generating -> packages/contracts-client/$($bt.Name)"
    $bArgs = @('contract', 'bindings', 'typescript') + $bt.Args + @('--output-dir', $outDir, '--overwrite')
    Run-Stellar $bArgs | Out-Null
}

Write-Host '=== [6/9] Seed Pool (3,000,000 USDC) & Execute Never-Cut Demo via owner_call ===' -ForegroundColor Cyan
# Fund LP & liquidator & strategy subsidy
Run-Stellar @('contract', 'invoke', '--id', $usdcId, '--source', 'deployer', '--network', 'testnet', '--', 'mint', '--to', $roles['lp'], '--amount', '30000000000000') | Out-Null
Run-Stellar @('contract', 'invoke', '--id', $usdcId, '--source', 'deployer', '--network', 'testnet', '--', 'mint', '--to', $roles['liquidator'], '--amount', '20000000000000') | Out-Null
Run-Stellar @('contract', 'invoke', '--id', $usdcId, '--source', 'deployer', '--network', 'testnet', '--', 'mint', '--to', $strategyId, '--amount', '500000000000') | Out-Null

$beats = New-Object System.Collections.ArrayList
function Add-Beat {
    param(
        [string]$Id, [string]$Action, [string]$Screen, [string]$Feature,
        [string]$Stage, [string]$Outcome, [string[]]$SimulatedInputs,
        [string]$RefusalName = $null, [string]$TxHash = $null,
        [Nullable[int]]$Ledger = $null, [hashtable]$Values = @{}
    )
    [void]$beats.Add([ordered]@{
        beatId          = $Id
        action          = $Action
        screen          = $Screen
        feature         = $Feature
        mode            = 'testnet'
        stage           = $Stage
        outcome         = $Outcome
        simulatedInputs = $SimulatedInputs
        refusalName     = $RefusalName
        txHash          = $TxHash
        ledger          = $Ledger
        explorerUrl     = if ($TxHash) { "$ExplorerTxBase$TxHash" } else { $null }
        values          = $Values
    })
}

# B01: LP Deposit 2,000,000 USDC (initial demo beat, then +1,000,000 after B10 for Loans #2/#3)
$lpDep = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'lp', '--network', 'testnet', '--', 'deposit', '--lp', $roles['lp'], '--amount', '20000000000000', '--min_shares', '1')
$poolAfterDep = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'lp', '--network', 'testnet', '--send=no', '--', 'pool_state')).Stdout | ConvertFrom-Json
Add-Beat -Id 'B01' -Action 'lp_deposit' -Screen 'SC-05' -Feature 'F6' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_usdc_sac') -TxHash $lpDep.TxHash -Ledger $lpDep.Ledger `
    -Values @{ amount = '20000000000000'; lpShares = $lpDep.Stdout.Trim('"'); poolCash = [string]$poolAfterDep.cash }

# B02a-c: Preauth, Deploy & Move-in for Alice
$aliceOriel = (Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'address_of', '--owner', $roles['alice'])).Stdout.Trim('"')
$preAuth = Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $aliceOriel, '--authorize', 'true')
$depAcct = Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'alice', '--network', 'testnet', '--', 'get_or_deploy', '--owner', $roles['alice'])
Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'mint', '--to', $roles['alice'], '--amount', '12000000000000') | Out-Null
$moveIn = Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--', 'transfer', '--from', $roles['alice'], '--to', $aliceOriel, '--amount', '12000000000000')
$balIn = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Add-Beat -Id 'B02a' -Action 'preauthorize_oriel_account' -Screen 'SC-01' -Feature 'F2' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share', 'simulated_issuer') -TxHash $preAuth.TxHash -Ledger $preAuth.Ledger `
    -Values @{ account = $aliceOriel; preDeployAuthorized = 'true' }
Add-Beat -Id 'B02b' -Action 'deploy_oriel_account' -Screen 'SC-01' -Feature 'F2' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @() -TxHash $depAcct.TxHash -Ledger $depAcct.Ledger `
    -Values @{ owner = $roles['alice']; account = $aliceOriel; matchesPredicted = 'true' }
Add-Beat -Id 'B02c' -Action 'move_in_fund_shares' -Screen 'SC-01' -Feature 'F3' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share') -TxHash $moveIn.TxHash -Ledger $moveIn.Ledger `
    -Values @{ from = $roles['alice']; to = $aliceOriel; amount = '12000000000000'; balanceAfter = $balIn }

# B03: Lookalike refusal
$lookQuote = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'quote_loan', '--asset', $lookalikeId, '--shares', '1000000000000', '--draw', '500000000000')).Stdout | ConvertFrom-Json
if ([int]$lookQuote.refusal -ne 300) { throw "Expected refusal 300" }
Add-Beat -Id 'B03' -Action 'quote_lookalike_refusal' -Screen 'SC-02' -Feature 'F4' -Stage 'simulation' -Outcome 'REFUSED' `
    -SimulatedInputs @('simulated_lookalike_token') -RefusalName 'UnknownIssuer' `
    -Values @{ lookalikeAsset = $lookalikeId; code = 'ORSH'; issuer = $roles['lookalike-issuer']; refusalCode = '300' }

# B04: Open Loan #1 via ORDINARY signTransaction owner_call(OpenLoan) — NO CAP-71!
$openCallArg = Esc-JsonArg @{ OpenLoan = @($orshId, '12000000000000', '10000000000000') }
$openRes = Run-Stellar @('contract', 'invoke', '--id', $aliceOriel, '--source', 'alice', '--network', 'testnet', '--', 'owner_call', '--call', $openCallArg)
$loan1Id = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'active_loan', '--account', $aliceOriel)).Stdout.Trim()
$healthOpen = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'health', '--loan_id', $loan1Id)).Stdout | ConvertFrom-Json
$usdcDrawn = (Run-Stellar @('contract', 'invoke', '--id', $usdcId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Write-Host "  Loan #$loan1Id opened via owner_call (ordinary signTransaction): tx=$($openRes.TxHash) ledger=$($openRes.Ledger) ltv=$($healthOpen.ltv_bps)"
Add-Beat -Id 'B04' -Action 'open_loan_owner_call' -Screen 'SC-02' -Feature 'F7' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share', 'simulated_usdc_sac', 'simulated_nav') -TxHash $openRes.TxHash -Ledger $openRes.Ledger `
    -Values @{ loanId = $loan1Id; pledged = '12000000000000'; draw = '10000000000000'; debt = [string]$healthOpen.debt; ltvBps = [string]$healthOpen.ltv_bps; accountUsdc = $usdcDrawn; signingPath = 'owner_call_signTransaction' }

# B05: Read-only simulateTransaction of owner_call(TransferAsset) -> LienActive #100
$stealCallArg = Esc-JsonArg @{ TransferAsset = @($orshId, $roles['alice'], '1000000000000') }
$stealBuild = Run-Stellar @('contract', 'invoke', '--id', $aliceOriel, '--source', 'alice', '--network', 'testnet', '--build-only', '--', 'owner_call', '--call', $stealCallArg)
$stealXdr = $stealBuild.Stdout.Trim()
$simLien = Invoke-Rpc -Method 'simulateTransaction' -Params @{ transaction = $stealXdr; authMode = 'record' }
if ($simLien.error -notmatch '#100') {
    throw "Expected Error(Contract, #100) from owner_call TransferAsset simulation, got: $($simLien | ConvertTo-Json -Depth 6 -Compress)"
}
$balAfterRef = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Write-Host "  owner_call(TransferAsset) REFUSED with $($simLien.error) at ledger $($simLien.latestLedger)"
Add-Beat -Id 'B05' -Action 'try_move_pledged_shares' -Screen 'SC-03' -Feature 'F1' -Stage 'simulation' -Outcome 'REFUSED' `
    -SimulatedInputs @('simulated_fund_share') -RefusalName 'LienActive' -Ledger ([int]$simLien.latestLedger) `
    -Values @{ attemptedAmount = '1000000000000'; refusalCode = '100'; balanceAfter = $balAfterRef; signingPath = 'owner_call_signTransaction' }

# Save raw LienActive #100 simulation fixture (same shape as packages/sdk/test/fixtures/lien-active-2026-12-19.json)
$simFixture = [ordered]@{
    source           = 'testnet-rpc'
    capturedOn       = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    capture          = 'Read-only simulateTransaction (authMode=record) of OrielAccount.owner_call(TransferAsset(ORSH)) while Loan #1 is active. No transaction submission; no private key or signed envelope included.'
    marketContractId = $marketId
    tokenContractId  = $orshId
    accountId        = $aliceOriel
    loanId           = [int]$loan1Id
    method           = 'owner_call'
    action           = 'TransferAsset'
    from             = $aliceOriel
    to               = $roles['alice']
    amount           = '1000000000000'
    authMode         = 'record'
    latestLedger     = [int]$simLien.latestLedger
    error            = [string]$simLien.error
    events           = @($simLien.events)
    results          = $null
}
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
$simFixturePath = Join-Path $DeploymentsDir 'owner-call-lien-active-simulation.json'
[System.IO.File]::WriteAllText($simFixturePath, ($simFixture | ConvertTo-Json -Depth 12) + "`n", $utf8NoBom)
Write-Host "  Wrote $simFixturePath"

# B06-B08: NAV mark-downs & StepTooLarge #401
$nav1 = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--', 'set_nav', '--publisher', $roles['issuer'], '--asset', $orshId, '--price', '9550000', '--override_step', 'false')
$healthAtRisk = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'health', '--loan_id', $loan1Id)).Stdout | ConvertFrom-Json
Add-Beat -Id 'B06' -Action 'mark_nav_warning' -Screen 'SC-07' -Feature 'F5' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_nav', 'simulated_issuer') -TxHash $nav1.TxHash -Ledger $nav1.Ledger `
    -Values @{ price = '9550000'; overrideStep = 'false'; loanState = [string]$healthAtRisk.state; ltvBps = [string]$healthAtRisk.ltv_bps }

$stepRef = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--send=no', '--', 'set_nav', '--publisher', $roles['issuer'], '--asset', $orshId, '--price', '9000000', '--override_step', 'false') -AllowError
if ($stepRef.ExitCode -eq 0 -or $stepRef.Combined -notmatch '#401') { throw "Expected #401 StepTooLarge" }
Add-Beat -Id 'B07' -Action 'mark_nav_step_refusal' -Screen 'SC-07' -Feature 'F5' -Stage 'simulation' -Outcome 'REFUSED' `
    -SimulatedInputs @('simulated_nav', 'simulated_issuer') -RefusalName 'StepTooLarge' `
    -Values @{ attemptedPrice = '9000000'; overrideStep = 'false'; refusalCode = '401' }

$nav2 = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--', 'set_nav', '--publisher', $roles['issuer'], '--asset', $orshId, '--price', '9000000', '--override_step', 'true')
$healthFore = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'health', '--loan_id', $loan1Id)).Stdout | ConvertFrom-Json
Add-Beat -Id 'B08' -Action 'mark_nav_stress_override' -Screen 'SC-07' -Feature 'F5' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_nav', 'simulated_issuer') -TxHash $nav2.TxHash -Ledger $nav2.Ledger `
    -Values @{ price = '9000000'; overrideStep = 'true'; loanState = [string]$healthFore.state; ltvBps = [string]$healthFore.ltv_bps }

# B09: Live foreclosure of Loan #1 (liquidator approves + forecloses)
Run-Stellar @('contract', 'invoke', '--id', $usdcId, '--source', 'liquidator', '--network', 'testnet', '--', 'approve', '--from', $roles['liquidator'], '--spender', $marketId, '--amount', '15000000000000', '--live_until_ledger', ([string]($nav2.Ledger + 5000))) | Out-Null
$foreRes = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'liquidator', '--network', 'testnet', '--', 'foreclose', '--loan_id', $loan1Id, '--liquidator', $roles['liquidator'])
$foreJson = $foreRes.Stdout | ConvertFrom-Json
$lienAfter = (Run-Stellar @('contract', 'invoke', '--id', $aliceOriel, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'liens', '--asset', $orshId)).Stdout.Trim()
$residualBal = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Write-Host "  Loan #1 foreclosed: tx=$($foreRes.TxHash) ledger=$($foreRes.Ledger) sold=$($foreJson.shares_sold) residual=$residualBal"
Add-Beat -Id 'B09' -Action 'keeper_foreclose' -Screen 'SC-06' -Feature 'F8' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share', 'simulated_usdc_sac', 'simulated_nav', 'simulated_liquidator') `
    -TxHash $foreRes.TxHash -Ledger $foreRes.Ledger `
    -Values @{
        loanId          = $loan1Id
        sharesSold      = [string]$foreJson.shares_sold
        sharesUnsold    = [string]$foreJson.shares_unsold
        proceeds        = [string]$foreJson.proceeds
        feeCollected    = [string]$foreJson.fee_collected
        badDebt         = [string]$foreJson.bad_debt
        residualBalance = $residualBal
        lienCleared     = [string]($lienAfter -eq 'null')
    }

# B10: Post-foreclosure move-out via owner_call(TransferAsset)
$moveOutCallArg = Esc-JsonArg @{ TransferAsset = @($orshId, $roles['alice'], $residualBal) }
$moveOutRes = Run-Stellar @('contract', 'invoke', '--id', $aliceOriel, '--source', 'alice', '--network', 'testnet', '--', 'owner_call', '--call', $moveOutCallArg)
$finalOrielBal = (Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $aliceOriel)).Stdout.Trim('"')
Write-Host "  Post-foreclose move-out via owner_call OK: tx=$($moveOutRes.TxHash) ledger=$($moveOutRes.Ledger) balAfter=$finalOrielBal"
Add-Beat -Id 'B10' -Action 'move_out_residual_shares' -Screen 'SC-03' -Feature 'F3' -Stage 'landed' -Outcome 'SUCCESS' `
    -SimulatedInputs @('simulated_fund_share') -TxHash $moveOutRes.TxHash -Ledger $moveOutRes.Ledger `
    -Values @{ amount = $residualBal; to = $roles['alice']; accountBalanceAfter = $finalOrielBal; signingPath = 'owner_call_signTransaction' }

Write-Host '=== [7/9] Reset NAV 1.00, Top-Up Pool, Open Loan #2 (Alice) & Loan #3 (Bob) ===' -ForegroundColor Cyan
$navReset = Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet', '--', 'set_nav', '--publisher', $roles['issuer'], '--asset', $orshId, '--price', '10000000', '--override_step', 'true')
# Add +1,000,000 USDC LP liquidity so Pool comfortably covers Loan #2 (1M) + Loan #3 (450k) + Dylan browser borrow
Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'lp', '--network', 'testnet', '--', 'deposit', '--lp', $roles['lp'], '--amount', '10000000000000', '--min_shares', '1') | Out-Null

# Loan #2 (OPEN — Alice, for live SDK read & LienActive refusal)
Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'mint', '--to', $aliceOriel, '--amount', '12000000000000') | Out-Null
$loan2Res = Run-Stellar @('contract', 'invoke', '--id', $aliceOriel, '--source', 'alice', '--network', 'testnet', '--', 'owner_call', '--call', $openCallArg)
Write-Host "  Loan #2 (Alice, OPEN) landed via owner_call: tx=$($loan2Res.TxHash) ledger=$($loan2Res.Ledger)"

# Loan #3 (OPEN — Bob, ready for live foreclosure demo)
$bobOriel = (Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'bob', '--network', 'testnet', '--send=no', '--', 'address_of', '--owner', $roles['bob'])).Stdout.Trim('"')
Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $bobOriel, '--authorize', 'true') | Out-Null
Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'bob', '--network', 'testnet', '--', 'get_or_deploy', '--owner', $roles['bob']) | Out-Null
Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'mint', '--to', $bobOriel, '--amount', '6000000000000') | Out-Null
$bobOpenArg = Esc-JsonArg @{ OpenLoan = @($orshId, '6000000000000', '4500000000000') }
$loan3Res = Run-Stellar @('contract', 'invoke', '--id', $bobOriel, '--source', 'bob', '--network', 'testnet', '--', 'owner_call', '--call', $bobOpenArg)
Write-Host "  Loan #3 (Bob=$bobOriel, OPEN for live foreclose demo) landed via owner_call: tx=$($loan3Res.TxHash) ledger=$($loan3Res.Ledger)"

Write-Host '=== [8/9] Deploy & Fund Founder Dylan OrielAccount (GASDAW...RSOL) ===' -ForegroundColor Cyan
$dylanOriel = (Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'deployer', '--network', 'testnet', '--send=no', '--', 'address_of', '--owner', $FounderDylanG)).Stdout.Trim('"')
$dylanAuth = Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $dylanOriel, '--authorize', 'true')
$dylanDeploy = Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'deployer', '--network', 'testnet', '--', 'get_or_deploy', '--owner', $FounderDylanG)
$dylanMint = Run-Stellar @('contract', 'invoke', '--id', $orshId, '--source', 'issuer', '--network', 'testnet', '--', 'mint', '--to', $dylanOriel, '--amount', '15000000000000')
Write-Host "  Founder Dylan OrielAccount deployed & funded: $dylanOriel (1,500,000 ORSH, deployTx=$($dylanDeploy.TxHash), mintTx=$($dylanMint.TxHash))"

Write-Host '=== [9/9] Write deployments/testnet-owner-call.json & Receipts ===' -ForegroundColor Cyan
$gitCommit = (& git -C $RepoRoot rev-parse HEAD).Trim()
$shortCommit = (& git -C $RepoRoot rev-parse --short HEAD).Trim()

$manifest = [ordered]@{
    schemaVersion     = '1.0.0'
    network           = 'testnet'
    networkPassphrase = $ExpectedPassphrase
    protocol          = 30
    rpcUrl            = $RpcUrl
    horizonUrl        = $HorizonUrl
    gitCommit         = $gitCommit
    bindingRevision   = "v0.3-owner-call-$shortCommit"
    deployedAt        = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    deploymentLedger  = [int]$setStratRes.Ledger
    contracts         = [ordered]@{
        'nav-feed'      = [ordered]@{
            contractId        = $navFeedId
            wasmHash          = $localWasmSha['nav-feed']
            deployedLedger    = [int]$depFeed.Ledger
            deployerPublicKey = $roles['deployer']
            deployTxHash      = $depFeed.TxHash
        }
        'oriel-factory' = [ordered]@{
            contractId        = $factoryId
            wasmHash          = $localWasmSha['oriel-factory']
            deployedLedger    = [int]$depFactory.Ledger
            deployerPublicKey = $roles['deployer']
            deployTxHash      = $depFactory.TxHash
        }
        'oriel-market'  = [ordered]@{
            contractId        = $marketId
            wasmHash          = $localWasmSha['oriel-market']
            deployedLedger    = [int]$depMarket.Ledger
            deployerPublicKey = $roles['deployer']
            deployTxHash      = $depMarket.TxHash
        }
        'safe-strategy' = [ordered]@{
            contractId        = $strategyId
            wasmHash          = $localWasmSha['safe-strategy']
            deployedLedger    = [int]$depStrat.Ledger
            deployerPublicKey = $roles['deployer']
            deployTxHash      = $depStrat.TxHash
        }
    }
    accountTemplate   = [ordered]@{
        wasmHash          = $accountWasmHash
        localWasmSha256   = $localWasmSha['oriel-account']
        factoryContractId = $factoryId
        uploadLedger      = if ($uploadAcct.Ledger) { [int]$uploadAcct.Ledger } else { $null }
        uploadTxHash      = $uploadAcct.TxHash
    }
    assets            = [ordered]@{
        fundShare = [ordered]@{
            contractId = $orshId
            code       = 'ORSH'
            issuer     = $roles['issuer']
            decimals   = 7
            simulated  = $true
            kind       = 'sac'
            flags      = [ordered]@{
                auth_required         = [bool]$issuerAcct.flags.auth_required
                auth_revocable        = [bool]$issuerAcct.flags.auth_revocable
                auth_clawback_enabled = [bool]$issuerAcct.flags.auth_clawback_enabled
            }
        }
        usdc      = [ordered]@{
            contractId = $usdcId
            code       = 'USDC'
            issuer     = $roles['deployer']
            decimals   = 7
            simulated  = $true
            kind       = 'sac'
            s6Decision = 'Simulated testnet USDC SAC per INTEGRATIONS.md 3.7 fallback.'
        }
        lookalike = [ordered]@{
            contractId = $lookalikeId
            code       = 'ORSH'
            issuer     = $roles['lookalike-issuer']
            decimals   = 7
            simulated  = $true
            kind       = 'sac'
        }
    }
    roles             = [ordered]@{
        deployer        = $roles['deployer']
        admin           = $roles['deployer']
        issuer          = $roles['issuer']
        navPublisher    = $roles['issuer']
        lp              = $roles['lp']
        liquidator      = $roles['liquidator']
        keeper          = $roles['keeper']
        alice           = $roles['alice']
        lookalikeIssuer = $roles['lookalike-issuer']
    }
    setupTransactions = [ordered]@{
        bindMarket    = [ordered]@{ hash = $bindRes.TxHash; ledger = [int]$bindRes.Ledger }
        setPublisher  = [ordered]@{ hash = $pubRes.TxHash; ledger = [int]$pubRes.Ledger }
        initialNav    = [ordered]@{ hash = $navInitRes.TxHash; ledger = [int]$navInitRes.Ledger; price = '10000000' }
        setAsset      = [ordered]@{ hash = $setAssetRes.TxHash; ledger = [int]$setAssetRes.Ledger }
        setLiquidator = [ordered]@{ hash = $setLiqRes.TxHash; ledger = [int]$setLiqRes.Ledger }
    }
    params            = $paramsObj
    assetConfig       = $assetCfgObj
}

$manifestOut = Join-Path $DeploymentsDir 'testnet-owner-call.json'
[System.IO.File]::WriteAllText($manifestOut, ($manifest | ConvertTo-Json -Depth 12) + "`n", $utf8NoBom)

$receiptsDoc = [ordered]@{
    schemaVersion         = '1.0.0'
    runId                 = "v0.3-owner-call-$((Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss'))"
    network               = 'testnet'
    deploymentFingerprint = "$($manifest.bindingRevision):$($marketId.Substring(0,8))"
    capturedAt            = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    marketContractId      = $marketId
    factoryContractId     = $factoryId
    navFeedContractId     = $navFeedId
    safeStrategyContractId = $strategyId
    aliceOrielAccount     = $aliceOriel
    bobOrielAccount       = $bobOriel
    dylanFounderG         = $FounderDylanG
    dylanOrielAccount     = $dylanOriel
    navTimestampsByLedger = [ordered]@{
        "$($navInitRes.Ledger)" = $navInitRes.CreatedAt
        "$($nav1.Ledger)"       = $nav1.CreatedAt
        "$($nav2.Ledger)"       = $nav2.CreatedAt
        "$($navReset.Ledger)"   = $navReset.CreatedAt
    }
    openLoans             = [ordered]@{
        loan2Alice = [ordered]@{ loanId = 2; owner = $roles['alice']; account = $aliceOriel; txHash = $loan2Res.TxHash; ledger = [int]$loan2Res.Ledger; pledged = '12000000000000'; draw = '10000000000000'; purpose = 'Live SDK read and LienActive #100 refusal' }
        loan3Bob   = [ordered]@{ loanId = 3; owner = $roles['bob']; account = $bobOriel; txHash = $loan3Res.TxHash; ledger = [int]$loan3Res.Ledger; pledged = '6000000000000'; draw = '4500000000000'; purpose = 'Live foreclosure demo target' }
    }
    founderSetup          = [ordered]@{
        owner       = $FounderDylanG
        account     = $dylanOriel
        authTx      = $dylanAuth.TxHash
        deployTx    = $dylanDeploy.TxHash
        mintTx      = $dylanMint.TxHash
        orshBalance = '15000000000000'
    }
    beats                 = $beats
}

$receiptsOut = Join-Path $DeploymentsDir 'testnet-owner-call-receipts.json'
[System.IO.File]::WriteAllText($receiptsOut, ($receiptsDoc | ConvertTo-Json -Depth 12) + "`n", $utf8NoBom)
Write-Host "Wrote $manifestOut & $receiptsOut" -ForegroundColor Green
Write-Host '=== Tier 1 + owner_call Live Testnet Redeploy & Proof COMPLETE ===' -ForegroundColor Green
