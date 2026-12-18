$ErrorActionPreference = 'Stop'

$RpcUrl = 'https://soroban-testnet.stellar.org'
$HorizonUrl = 'https://horizon-testnet.stellar.org'
$Passphrase = 'Test SDF Network ; September 2015'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Cap71Exe = Join-Path $PSScriptRoot 'cap71-tool\target\release\cap71-tool.exe'
$WasmDir = Join-Path $RepoRoot 'contracts\target\wasm32v1-none\release'
$ProbeWasm = Join-Path $RepoRoot 'contracts\target-probe\oriel_account.wasm'

function Invoke-Rpc {
    param([string]$Method, [hashtable]$Params = @{})
    $body = @{ jsonrpc = '2.0'; id = 1; method = $Method; params = $Params } | ConvertTo-Json -Depth 10 -Compress
    $resp = Invoke-RestMethod -Uri $RpcUrl -Method Post -ContentType 'application/json' -Body $body
    if ($resp.error) { throw "RPC $Method error: $($resp.error | ConvertTo-Json -Compress)" }
    return $resp.result
}

function Wait-Tx {
    param([string]$Hash)
    for ($i = 0; $i -lt 30; $i++) {
        $res = Invoke-Rpc -Method 'getTransaction' -Params @{ hash = $Hash }
        if ($res.status -eq 'SUCCESS' -or $res.status -eq 'FAILED') { return $res }
        Start-Sleep -Seconds 2
    }
    throw "Timed out waiting for tx $Hash"
}

function Run-Stellar {
    param([string[]]$ArgsList)
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $out = & stellar @ArgsList 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prev
    return [PSCustomObject]@{ ExitCode = $code; Output = ($out | Out-String).Trim() }
}

function Extract-ContractErrors {
    param($Events)
    if (-not $Events -or $Events.Count -eq 0) { return @() }
    $decoded = & $Cap71Exe 'decode-diag' @Events
    $found = @()
    foreach ($line in $decoded) {
        if ($line -match 'Contract\((\d+)\)') {
            $found += "Contract(#$($Matches[1]))"
        }
    }
    return @($found | Select-Object -Unique)
}

function Invoke-Cap71Flow {
    param(
        [string]$Label,
        [string[]]$BuildArgs,
        [string]$AccountId,
        [string]$Mode,
        [string]$DelegateSecretEnv,
        [string]$SourceSecretEnv,
        [bool]$Submit = $false,
        [bool]$ForceSubmit = $false
    )
    Write-Host "`n--- [$Label] (mode=$Mode, submit=$Submit) ---" -ForegroundColor Cyan
    $buildRes = Run-Stellar (@('contract', 'invoke', '--network', 'testnet', '--source', 'alice', '--build-only') + $BuildArgs)
    if ($buildRes.ExitCode -ne 0) { throw "Build-only failed for [$Label]: $($buildRes.Output)" }
    $baseTxXdr = (($buildRes.Output -split "`r?`n" | Where-Object { $_.Trim() -match '^[A-Za-z0-9+/=]{40,}$' }) | Select-Object -Last 1).Trim()

    $recSim = Invoke-Rpc -Method 'simulateTransaction' -Params @{ transaction = $baseTxXdr; authMode = 'record_allow_nonroot' }
    if ($recSim.error) {
        return [PSCustomObject]@{ label = $Label; mode = $Mode; stage = 'record'; status = 'RECORD_FAILED'; error = $recSim.error }
    }
    $recordedAuth = $recSim.results[0].auth[0]
    $latestLedger = [int]$recSim.latestLedger
    $expLedger = if ($Mode -eq 'expired') { $latestLedger - 5 } else { $latestLedger + 120 }

    $attachArgs = @('attach-cap71', '--tx-xdr', $baseTxXdr, '--recorded-auth-xdr', $recordedAuth, '--account-id', $AccountId, '--network-passphrase', $Passphrase, '--expiration-ledger', "$expLedger", '--mode', $Mode)
    if ($DelegateSecretEnv) { $attachArgs += @('--delegate-secret-env', $DelegateSecretEnv) }
    $attachedTxXdr = (& $Cap71Exe @attachArgs).Trim()

    $enfSim = Invoke-Rpc -Method 'simulateTransaction' -Params @{ transaction = $attachedTxXdr; authMode = 'enforce' }
    if ($enfSim.error) {
        $codes = Extract-ContractErrors $enfSim.events
        Write-Host "Enforcing REFUSED: $($enfSim.error) | diagErrors=$($codes -join ', ')" -ForegroundColor Yellow
        $sendAttempt = $null
        if ($ForceSubmit -and $recSim.transactionData) {
            $assembled = (& $Cap71Exe 'assemble-sign' '--tx-xdr' $attachedTxXdr '--soroban-data-xdr' $recSim.transactionData '--min-resource-fee' "$($recSim.minResourceFee)" '--network-passphrase' $Passphrase '--source-secret-env' $SourceSecretEnv).Trim()
            $sendRes = Invoke-Rpc -Method 'sendTransaction' -Params @{ transaction = $assembled }
            Write-Host "Direct sendTransaction attempt: status=$($sendRes.status) hash=$($sendRes.hash)" -ForegroundColor Yellow
            $txFinal = $null
            if ($sendRes.status -eq 'PENDING') {
                $txFinal = Wait-Tx -Hash $sendRes.hash
                Write-Host "Direct sendTransaction ledger outcome: status=$($txFinal.status) ledger=$($txFinal.ledger)" -ForegroundColor Yellow
            }
            $sendAttempt = [PSCustomObject]@{
                status      = $sendRes.status
                hash        = $sendRes.hash
                finalStatus = if ($txFinal) { $txFinal.status } else { $null }
                finalLedger = if ($txFinal) { [int]$txFinal.ledger } else { $null }
            }
        }
        return [PSCustomObject]@{
            label              = $Label
            mode               = $Mode
            stage              = 'enforce'
            status             = 'REFUSED'
            error              = $enfSim.error
            diagContractErrors = $codes
            sendAttempt        = $sendAttempt
            ledger             = $latestLedger
        }
    }

    Write-Host "Enforcing PASSED (minResourceFee=$($enfSim.minResourceFee))" -ForegroundColor Green
    if (-not $Submit) {
        return [PSCustomObject]@{ label = $Label; mode = $Mode; stage = 'enforce'; status = 'SIMULATED_OK'; minResourceFee = $enfSim.minResourceFee; ledger = $latestLedger }
    }
    $signed = (& $Cap71Exe 'assemble-sign' '--tx-xdr' $attachedTxXdr '--soroban-data-xdr' $enfSim.transactionData '--min-resource-fee' "$($enfSim.minResourceFee)" '--network-passphrase' $Passphrase '--source-secret-env' $SourceSecretEnv).Trim()
    $sendRes = Invoke-Rpc -Method 'sendTransaction' -Params @{ transaction = $signed }
    if ($sendRes.status -eq 'ERROR') {
        return [PSCustomObject]@{ label = $Label; mode = $Mode; stage = 'send'; status = 'SEND_ERROR'; error = $sendRes.errorResultXdr; hash = $sendRes.hash }
    }
    $final = Wait-Tx -Hash $sendRes.hash
    Write-Host "Landed on testnet: status=$($final.status) ledger=$($final.ledger) hash=$($sendRes.hash)" -ForegroundColor Green
    return [PSCustomObject]@{
        label          = $Label
        mode           = $Mode
        stage          = 'landed'
        status         = $final.status
        hash           = $sendRes.hash
        ledger         = [int]$final.ledger
        minResourceFee = $enfSim.minResourceFee
    }
}

$evidence = [ordered]@{
    date       = (Get-Date -Format 'yyyy-MM-ddTHH:mm:ssZ')
    network    = 'testnet'
    passphrase = $Passphrase
    rpcUrl     = $RpcUrl
    actors     = [ordered]@{}
    s1         = [ordered]@{}
    s4         = [ordered]@{}
    s2         = [ordered]@{}
    s3         = [ordered]@{}
}

try {
    foreach ($r in @('deployer', 'issuer', 'alice', 'lp', 'liquidator', 'keeper', 'lookalike-issuer')) {
        $evidence.actors[$r] = (stellar keys public-key $r -q).Trim()
    }
    $deployerG = $evidence.actors['deployer']
    $issuerG = $evidence.actors['issuer']
    $aliceG = $evidence.actors['alice']
    $lpG = $evidence.actors['lp']
    $liquidatorG = $evidence.actors['liquidator']

    $env:ORIEL_ALICE_SK = (stellar keys secret alice -q).Trim()
    $env:ORIEL_LIQ_SK = (stellar keys secret liquidator -q).Trim()

    Write-Host "=== SPIKE S1: Regulated SAC Pre-Authorization & Deterministic Factory ===" -ForegroundColor Magenta

    $acctInfo = Invoke-RestMethod -Uri "$HorizonUrl/accounts/$issuerG"
    if (-not ($acctInfo.flags.auth_required -and $acctInfo.flags.auth_revocable -and $acctInfo.flags.auth_clawback_enabled)) {
        $r = Run-Stellar @('tx', 'new', 'set-options', '--source', 'issuer', '--network', 'testnet', '--set-required', '--set-revocable', '--set-clawback-enabled')
        if ($r.ExitCode -ne 0) { throw "set-options failed: $($r.Output)" }
        Start-Sleep -Seconds 2
        $acctInfo = Invoke-RestMethod -Uri "$HorizonUrl/accounts/$issuerG"
    }
    $evidence.s1.issuerFlags = $acctInfo.flags

    $fundAsset = "ORSH:$issuerG"
    $stableAsset = "OUSDC:$deployerG"
    $fundId = (stellar contract asset id --asset $fundAsset --network testnet -q).Trim()
    $null = Run-Stellar @('contract', 'asset', 'deploy', '--asset', $fundAsset, '--source', 'issuer', '--network', 'testnet')
    $stableId = (stellar contract asset id --asset $stableAsset --network testnet -q).Trim()
    $null = Run-Stellar @('contract', 'asset', 'deploy', '--asset', $stableAsset, '--source', 'deployer', '--network', 'testnet')

    $evidence.s1.fundAsset = $fundAsset
    $evidence.s1.fundSacId = $fundId
    $evidence.s1.stableAsset = $stableAsset
    $evidence.s1.stableSacId = $stableId

    # Upload WASMs and deploy fresh factory + spike-market + spike-forwarder
    $acctWasm = Join-Path $WasmDir 'oriel_account.wasm'
    $factWasm = Join-Path $WasmDir 'oriel_factory.wasm'
    $mktWasm = Join-Path $WasmDir 'spike_market.wasm'
    $fwdWasm = Join-Path $WasmDir 'spike_forwarder.wasm'

    $rUp = Run-Stellar @('contract', 'upload', '--wasm', $acctWasm, '--source', 'deployer', '--network', 'testnet')
    if ($rUp.ExitCode -ne 0) { throw "upload failed: $($rUp.Output)" }
    $acctWasmHash = (($rUp.Output -split "`r?`n" | Where-Object { $_.Trim() -match '^[0-9a-f]{64}$' }) | Select-Object -Last 1).Trim()

    $rFact = Run-Stellar @('contract', 'deploy', '--wasm', $factWasm, '--source', 'deployer', '--network', 'testnet', '--', '--admin', $deployerG, '--account_wasm_hash', $acctWasmHash, '--stablecoin', $stableId)
    if ($rFact.ExitCode -ne 0) { throw "factory deploy failed: $($rFact.Output)" }
    $factoryId = (($rFact.Output -split "`r?`n" | Where-Object { $_.Trim() -match '^C[A-Z2-7]{55}$' }) | Select-Object -Last 1).Trim()

    $rMkt = Run-Stellar @('contract', 'deploy', '--wasm', $mktWasm, '--source', 'deployer', '--network', 'testnet', '--', '--admin', $deployerG, '--factory', $factoryId, '--stablecoin', $stableId)
    if ($rMkt.ExitCode -ne 0) { throw "market deploy failed: $($rMkt.Output)" }
    $marketId = (($rMkt.Output -split "`r?`n" | Where-Object { $_.Trim() -match '^C[A-Z2-7]{55}$' }) | Select-Object -Last 1).Trim()

    $rFwd = Run-Stellar @('contract', 'deploy', '--wasm', $fwdWasm, '--source', 'deployer', '--network', 'testnet')
    if ($rFwd.ExitCode -ne 0) { throw "forwarder deploy failed: $($rFwd.Output)" }
    $forwarderId = (($rFwd.Output -split "`r?`n" | Where-Object { $_.Trim() -match '^C[A-Z2-7]{55}$' }) | Select-Object -Last 1).Trim()

    $rBind = Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'deployer', '--network', 'testnet', '--', 'bind_market', '--admin', $deployerG, '--market', $marketId)
    if ($rBind.ExitCode -ne 0) { throw "bind_market failed: $($rBind.Output)" }

    $evidence.s1.accountWasmHash = $acctWasmHash
    $evidence.s1.factoryId = $factoryId
    $evidence.s1.spikeMarketId = $marketId
    $evidence.s1.spikeForwarderId = $forwarderId
    Write-Host "Deployed factory=$factoryId market=$marketId forwarder=$forwarderId" -ForegroundColor Green

    # Predict Alice Oriel address ON-CHAIN and OFF-CHAIN before deploy
    $rPred = Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'address_of', '--owner', $aliceG)
    $predOnchain = (($rPred.Output -replace '"', '' -split "`r?`n" | Where-Object { $_.Trim() -match '^C[A-Z2-7]{55}$' }) | Select-Object -Last 1).Trim()
    $predOffchain = (& $Cap71Exe 'predict-address' '--factory-id' $factoryId '--owner' $aliceG '--network-passphrase' $Passphrase).Trim()
    if ($predOnchain -ne $predOffchain) { throw "Address mismatch!" }
    $evidence.s1.predictedAliceOriel = $predOnchain
    $evidence.s1.offchainMatchesOnchain = $true
    Write-Host "Predicted Alice Oriel (on-chain == off-chain): $predOnchain" -ForegroundColor Green

    # S1 CORE: Pre-authorize predicted C-address BEFORE deploy
    $rPreAuth = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $predOnchain, '--authorize', 'true')
    if ($rPreAuth.ExitCode -ne 0) { throw "preauth failed: $($rPreAuth.Output)" }
    $preauthLedger = (Invoke-Rpc -Method 'getLatestLedger').sequence
    $rAuthCheck = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'authorized', '--id', $predOnchain)
    $evidence.s1.preauthLedger = [int]$preauthLedger
    $evidence.s1.preauthConfirmed = $rAuthCheck.Output.Trim()
    Write-Host "Pre-authorized BEFORE deploy! ledger=$preauthLedger authorized=$($evidence.s1.preauthConfirmed)" -ForegroundColor Green

    # Ensure classic trustlines & authorizations (alice & liquidator authorized; lp unauthorized)
    foreach ($holder in @('alice', 'liquidator', 'lp')) {
        $null = Run-Stellar @('tx', 'new', 'change-trust', '--line', $fundAsset, '--source', $holder, '--network', 'testnet')
    }
    $null = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $aliceG, '--authorize', 'true')
    $null = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $liquidatorG, '--authorize', 'true')
    $rMint = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'issuer', '--network', 'testnet', '--', 'mint', '--to', $aliceG, '--amount', '15000000000000')
    if ($rMint.ExitCode -ne 0) { throw "mint failed: $($rMint.Output)" }

    # Deploy Alice Oriel AFTER pre-authorization
    $rDeploy = Run-Stellar @('contract', 'invoke', '--id', $factoryId, '--source', 'alice', '--network', 'testnet', '--', 'get_or_deploy', '--owner', $aliceG)
    if ($rDeploy.ExitCode -ne 0) { throw "get_or_deploy failed: $($rDeploy.Output)" }
    $deployedAddr = (($rDeploy.Output -replace '"', '' -split "`r?`n" | Where-Object { $_.Trim() -match '^C[A-Z2-7]{55}$' }) | Select-Object -Last 1).Trim()
    $deployLedger = (Invoke-Rpc -Method 'getLatestLedger').sequence
    if ($deployedAddr -ne $predOnchain) { throw "deployed != predicted" }
    $evidence.s1.deployedAliceOriel = $deployedAddr
    $evidence.s1.deployLedger = [int]$deployLedger
    Write-Host "Deployed Alice Oriel: $deployedAddr (ledger=$deployLedger > preauth=$preauthLedger)" -ForegroundColor Green

    # Move in 15_000_000_000_000 ORSH
    $rMoveIn = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'alice', '--network', 'testnet', '--', 'transfer', '--from', $aliceG, '--to', $deployedAddr, '--amount', '15000000000000')
    if ($rMoveIn.ExitCode -ne 0) { throw "move-in failed: $($rMoveIn.Output)" }
    $evidence.s1.aliceOrielBalanceAfterMoveIn = (Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $deployedAddr)).Output.Trim()
    $rNegLp = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'issuer', '--network', 'testnet', '--send=no', '--', 'mint', '--to', $lpG, '--amount', '10000000')
    $evidence.s1.unapprovedHolderRefused = ($rNegLp.ExitCode -ne 0)
    Write-Host "Move-in balance=$($evidence.s1.aliceOrielBalanceAfterMoveIn), unapproved LP refused=$($evidence.s1.unapprovedHolderRefused)" -ForegroundColor Green

    Write-Host "`n=== SPIKE S4 (Contract CAP-71 Side): Delegated Owner Auth ===" -ForegroundColor Magenta
    $evidence.s4.ownerDelegatedCall = Invoke-Cap71Flow -Label 'S4a owner delegated call' -BuildArgs @('--id', $marketId, '--', 'spike_owner_gated', '--account', $deployedAddr, '--tag', '42') -AccountId $deployedAddr -Mode 'owner' -DelegateSecretEnv 'ORIEL_ALICE_SK' -SourceSecretEnv 'ORIEL_ALICE_SK' -Submit $true
    $evidence.s4.wrongDelegate = Invoke-Cap71Flow -Label 'S4b wrong delegate (#105)' -BuildArgs @('--id', $marketId, '--', 'spike_owner_gated', '--account', $deployedAddr, '--tag', '43') -AccountId $deployedAddr -Mode 'wrong-delegate' -DelegateSecretEnv 'ORIEL_LIQ_SK' -SourceSecretEnv 'ORIEL_ALICE_SK'
    $evidence.s4.noDelegates = Invoke-Cap71Flow -Label 'S4c no delegates (#106)' -BuildArgs @('--id', $marketId, '--', 'spike_owner_gated', '--account', $deployedAddr, '--tag', '44') -AccountId $deployedAddr -Mode 'no-delegates' -DelegateSecretEnv '' -SourceSecretEnv 'ORIEL_ALICE_SK'
    $evidence.s4.expiredEntry = Invoke-Cap71Flow -Label 'S4d expired auth entry' -BuildArgs @('--id', $marketId, '--', 'spike_owner_gated', '--account', $deployedAddr, '--tag', '45') -AccountId $deployedAddr -Mode 'expired' -DelegateSecretEnv 'ORIEL_ALICE_SK' -SourceSecretEnv 'ORIEL_ALICE_SK'

    Write-Host "`n=== SPIKE S2: Account Policy Guard (Direct, Nested, Approval, Read Probe) ===" -ForegroundColor Magenta
    $evidence.s2.unpledgedTransferControl = Invoke-Cap71Flow -Label 'S2a unpledged control transfer' -BuildArgs @('--id', $fundId, '--', 'transfer', '--from', $deployedAddr, '--to', $aliceG, '--amount', '1000000000') -AccountId $deployedAddr -Mode 'owner' -DelegateSecretEnv 'ORIEL_ALICE_SK' -SourceSecretEnv 'ORIEL_ALICE_SK' -Submit $true

    $liveUntil = (Invoke-Rpc -Method 'getLatestLedger').sequence + 500
    $evidence.s2.approvalDisabledGuard = Invoke-Cap71Flow -Label 'S2b non-stable approve (#102)' -BuildArgs @('--id', $fundId, '--', 'approve', '--from', $deployedAddr, '--spender', $liquidatorG, '--amount', '1000000000', '--live_until_ledger', "$liveUntil") -AccountId $deployedAddr -Mode 'owner' -DelegateSecretEnv 'ORIEL_ALICE_SK' -SourceSecretEnv 'ORIEL_ALICE_SK'

    $rLien = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet', '--', 'spike_register_lien', '--admin', $deployerG, '--account', $deployedAddr, '--asset', $fundId, '--loan_id', '1', '--amount', '14000000000000')
    if ($rLien.ExitCode -ne 0) { throw "register_lien failed: $($rLien.Output)" }
    $evidence.s2.lienRegistered = (Run-Stellar @('contract', 'invoke', '--id', $deployedAddr, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'liens', '--asset', $fundId)).Output.Trim()
    Write-Host "S2c Lien registered: $($evidence.s2.lienRegistered)" -ForegroundColor Green

    $evidence.s2.directPledgedTransferRefusal = Invoke-Cap71Flow -Label 'S2d direct pledged transfer (#100 LienActive)' -BuildArgs @('--id', $fundId, '--', 'transfer', '--from', $deployedAddr, '--to', $aliceG, '--amount', '1000000000') -AccountId $deployedAddr -Mode 'owner' -DelegateSecretEnv 'ORIEL_ALICE_SK' -SourceSecretEnv 'ORIEL_ALICE_SK' -ForceSubmit $true
    $evidence.s2.nestedPledgedTransferRefusal = Invoke-Cap71Flow -Label 'S2e nested forwarder pledged transfer (#100 LienActive)' -BuildArgs @('--id', $forwarderId, '--', 'forward_transfer', '--token', $fundId, '--from', $deployedAddr, '--to', $aliceG, '--amount', '1000000000') -AccountId $deployedAddr -Mode 'owner' -DelegateSecretEnv 'ORIEL_ALICE_SK' -SourceSecretEnv 'ORIEL_ALICE_SK'
    $evidence.s2.balanceAfterRefusals = (Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $deployedAddr)).Output.Trim()

    if (Test-Path $ProbeWasm) {
        Write-Host "`n--- [S2f: Cross-contract read inside __check_auth probe] ---" -ForegroundColor Cyan
        $rProbeDeploy = Run-Stellar @('contract', 'deploy', '--wasm', $ProbeWasm, '--source', 'deployer', '--network', 'testnet', '--', '--owner', $aliceG, '--market', $marketId, '--stablecoin', $stableId)
        if ($rProbeDeploy.ExitCode -eq 0) {
            $probeAcct = (($rProbeDeploy.Output -split "`r?`n" | Where-Object { $_.Trim() -match '^C[A-Z2-7]{55}$' }) | Select-Object -Last 1).Trim()
            $evidence.s2.readProbeAccount = $probeAcct
            $evidence.s2.readProbeResult = Invoke-Cap71Flow -Label 'S2f cross-contract read in __check_auth' -BuildArgs @('--id', $marketId, '--', 'spike_owner_gated', '--account', $probeAcct, '--tag', '99') -AccountId $probeAcct -Mode 'owner' -DelegateSecretEnv 'ORIEL_ALICE_SK' -SourceSecretEnv 'ORIEL_ALICE_SK' -Submit $true
        }
    }

    Write-Host "`n=== SPIKE S3: Market-Only Release to Liquidator ===" -ForegroundColor Magenta
    $rWrong = Run-Stellar @('contract', 'invoke', '--id', $deployedAddr, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'release_to_liquidator', '--market', $aliceG, '--asset', $fundId, '--loan_id', '1', '--amount', '5000000000000', '--liquidator', $liquidatorG)
    $evidence.s3.wrongMarketRefusal = ($rWrong.Output -split "`r?`n" | Select-Object -Last 3) -join ' | '
    Write-Host "S3a wrong market: $($evidence.s3.wrongMarketRefusal)" -ForegroundColor Yellow

    $rSpoof = Run-Stellar @('contract', 'invoke', '--id', $deployedAddr, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'release_to_liquidator', '--market', $marketId, '--asset', $fundId, '--loan_id', '1', '--amount', '5000000000000', '--liquidator', $liquidatorG)
    $evidence.s3.spoofedMarketRefusal = ($rSpoof.Output -split "`r?`n" | Select-Object -Last 3) -join ' | '
    Write-Host "S3b spoofed market: $($evidence.s3.spoofedMarketRefusal)" -ForegroundColor Yellow

    $rFreeze = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $liquidatorG, '--authorize', 'false')
    if ($rFreeze.ExitCode -ne 0) { throw "freeze failed" }
    $rFrozen = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet', '--send=no', '--', 'spike_foreclose', '--admin', $deployerG, '--account', $deployedAddr, '--asset', $fundId, '--loan_id', '1', '--amount', '5000000000000', '--liquidator', $liquidatorG)
    $evidence.s3.frozenLiquidatorRefusal = ($rFrozen.Output -split "`r?`n" | Select-Object -Last 4) -join ' | '
    Write-Host "S3c frozen liquidator: $($evidence.s3.frozenLiquidatorRefusal)" -ForegroundColor Yellow
    $rUnfreeze = Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'issuer', '--network', 'testnet', '--', 'set_authorized', '--id', $liquidatorG, '--authorize', 'true')
    if ($rUnfreeze.ExitCode -ne 0) { throw "unfreeze failed" }

    $liqBalBefore = (Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $liquidatorG)).Output.Trim()
    $rFore = Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet', '--', 'spike_foreclose', '--admin', $deployerG, '--account', $deployedAddr, '--asset', $fundId, '--loan_id', '1', '--amount', '5000000000000', '--liquidator', $liquidatorG)
    if ($rFore.ExitCode -ne 0) { throw "S3d foreclose failed: $($rFore.Output)" }
    $evidence.s3.forecloseLedger = [int](Invoke-Rpc -Method 'getLatestLedger').sequence
    $evidence.s3.forecloseSoldReturn = ($rFore.Output -split "`r?`n" | Select-Object -Last 1).Trim()
    $evidence.s3.liquidatorBalanceBefore = $liqBalBefore
    $evidence.s3.liquidatorBalanceAfter = (Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $liquidatorG)).Output.Trim()
    $evidence.s3.aliceOrielResidualBalance = (Run-Stellar @('contract', 'invoke', '--id', $fundId, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'balance', '--id', $deployedAddr)).Output.Trim()
    $evidence.s3.lienAfterForeclose = (Run-Stellar @('contract', 'invoke', '--id', $deployedAddr, '--source', 'alice', '--network', 'testnet', '--send=no', '--', 'liens', '--asset', $fundId)).Output.Trim()
    Write-Host "S3d Foreclose SUCCEEDED! liqBefore=$liqBalBefore liqAfter=$($evidence.s3.liquidatorBalanceAfter) residual=$($evidence.s3.aliceOrielResidualBalance) lien=$($evidence.s3.lienAfterForeclose)" -ForegroundColor Green

    $evidence.s3.postForecloseMoveOut = Invoke-Cap71Flow -Label 'S3e post-foreclose move-out' -BuildArgs @('--id', $fundId, '--', 'transfer', '--from', $deployedAddr, '--to', $aliceG, '--amount', '1000000000') -AccountId $deployedAddr -Mode 'owner' -DelegateSecretEnv 'ORIEL_ALICE_SK' -SourceSecretEnv 'ORIEL_ALICE_SK' -Submit $true

    $outPath = Join-Path $RepoRoot 'deployments\spike-s1-s4.json'
    New-Item -ItemType Directory -Force -Path (Split-Path $outPath) | Out-Null
    $evidence | ConvertTo-Json -Depth 10 | Set-Content -Path $outPath -Encoding UTF8
    Write-Host "`nALL SPIKES S1-S4 COMPLETED! Saved to $outPath" -ForegroundColor Green
} finally {
    Remove-Item Env:ORIEL_ALICE_SK, Env:ORIEL_LIQ_SK -ErrorAction SilentlyContinue
}
