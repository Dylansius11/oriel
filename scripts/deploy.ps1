<#
.SYNOPSIS
  Oriel Tier 0 Gate G2 deployment script (LB-20, LB-21).
  Builds WASMs, ensures testnet SAC assets (ORSH, simulated USDC, lookalike ORSH),
  deploys nav-feed, oriel-account WASM, oriel-factory, oriel-market, wires all roles,
  regenerates packages/contracts-client/ TypeScript bindings, and writes deployments/testnet.json.

.NOTES
  Testnet only. Requires funded Stellar CLI 30.1.0 identities:
  deployer, issuer, alice, lp, liquidator, keeper, lookalike-issuer.
#>
[CmdletBinding()]
param(
    [switch]$SkipBuild,
    [switch]$SkipBindings
)

$ErrorActionPreference = 'Stop'

# Strip TDM-GCC from PATH so Rust x86_64-pc-windows-gnu uses self-contained MinGW linker
$env:PATH = ($env:PATH -split ';' | Where-Object { $_ -notmatch 'TDM-GCC' }) -join ';'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ContractsDir = Join-Path $RepoRoot 'contracts'
$WasmDir = Join-Path $ContractsDir 'target\wasm32v1-none\release'
$DeploymentsDir = Join-Path $RepoRoot 'deployments'
$BindingsRoot = Join-Path $RepoRoot 'packages\contracts-client'
$RpcUrl = 'https://soroban-testnet.stellar.org'
$HorizonUrl = 'https://horizon-testnet.stellar.org'
$ExpectedPassphrase = 'Test SDF Network ; September 2015'

function Invoke-Rpc {
    param([string]$Method, [hashtable]$Params = @{})
    $body = @{ jsonrpc = '2.0'; id = 1; method = $Method; params = $Params } | ConvertTo-Json -Depth 10 -Compress
    $resp = Invoke-RestMethod -Method Post -Uri $RpcUrl -ContentType 'application/json' -Body $body
    if ($resp.error) {
        throw "RPC error on ${Method}: $($resp.error | ConvertTo-Json -Compress)"
    }
    return $resp.result
}

function Run-Stellar {
    param([string[]]$ArgsList)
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
    if ($code -ne 0) {
        Write-Host "FAILED: stellar $($ArgsList -join ' ')" -ForegroundColor Red
        Write-Host ($stderrLines -join "`n") -ForegroundColor Yellow
        Write-Host ($stdoutLines -join "`n")
        throw "stellar exited with code $code"
    }
    $combined = ($stderrLines + $stdoutLines) -join "`n"
    $txHash = $null
    if ($combined -match 'Signing transaction:\s*([0-9a-f]{64})') {
        $txHash = $Matches[1]
    }
    $ledger = $null
    if ($txHash) {
        for ($i = 0; $i -lt 10; $i++) {
            $tx = Invoke-Rpc -Method 'getTransaction' -Params @{ hash = $txHash }
            if ($tx.status -eq 'SUCCESS') {
                $ledger = [int]$tx.ledger
                break
            }
            if ($tx.status -eq 'FAILED') {
                throw "Transaction $txHash FAILED on ledger $($tx.ledger)"
            }
            Start-Sleep -Milliseconds 1200
        }
    }
    return [pscustomobject]@{
        Stdout = ($stdoutLines -join "`n").Trim()
        Stderr = ($stderrLines -join "`n").Trim()
        TxHash = $txHash
        Ledger = $ledger
    }
}

function Esc-JsonArg {
    param([object]$Obj)
    $raw = $Obj | ConvertTo-Json -Depth 10 -Compress
    return $raw.Replace('"', '\"')
}

function Ensure-SacDeployed {
    param([string]$AssetSpec, [string]$SourceAlias)
    $idRes = Run-Stellar @('contract', 'asset', 'id', '--asset', $AssetSpec, '--network', 'testnet')
    $sacId = $idRes.Stdout.Trim()
    # Check if contract already exists via read-only decimals call
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & stellar contract invoke --id $sacId --source $SourceAlias --network testnet --send=no -- decimals 2>&1 | Out-Null
    $exists = ($LASTEXITCODE -eq 0)
    $ErrorActionPreference = $prevPref
    if ($exists) {
        Write-Host "  SAC already deployed: $AssetSpec -> $sacId"
        return [pscustomobject]@{ ContractId = $sacId; DeployTxHash = $null; DeployLedger = $null; AlreadyExisted = $true }
    }
    Write-Host "  Deploying SAC: $AssetSpec ..."
    $dep = Run-Stellar @('contract', 'asset', 'deploy', '--asset', $AssetSpec, '--source', $SourceAlias, '--network', 'testnet')
    return [pscustomobject]@{ ContractId = $sacId; DeployTxHash = $dep.TxHash; DeployLedger = $dep.Ledger; AlreadyExisted = $false }
}

Write-Host '=== [1/7] Preflight Stellar Testnet RPC & Identities ===' -ForegroundColor Cyan
$health = Invoke-Rpc -Method 'getHealth'
$net = Invoke-Rpc -Method 'getNetwork'
if ($health.status -ne 'healthy') { throw "Testnet RPC unhealthy: $($health | ConvertTo-Json -Compress)" }
if ($net.passphrase -ne $ExpectedPassphrase) { throw "Unexpected passphrase: $($net.passphrase)" }
if ([int]$net.protocolVersion -ne 30) { throw "Expected protocol 30, got $($net.protocolVersion)" }
Write-Host "  RPC healthy | Protocol $($net.protocolVersion) | Latest ledger $($health.latestLedger)"

$roles = [ordered]@{}
foreach ($alias in @('deployer', 'issuer', 'alice', 'lp', 'liquidator', 'keeper', 'lookalike-issuer')) {
    $pk = (Run-Stellar @('keys', 'public-key', $alias)).Stdout.Trim()
    $roles[$alias] = $pk
}
Write-Host "  Loaded 7 testnet identities (deployer=$($roles['deployer']))"

# Verify issuer regulated flags on Horizon
$issuerAcct = Invoke-RestMethod -Uri "$HorizonUrl/accounts/$($roles['issuer'])"
if (-not ($issuerAcct.flags.auth_required -and $issuerAcct.flags.auth_revocable -and $issuerAcct.flags.auth_clawback_enabled)) {
    Write-Host '  Setting AUTH_REQUIRED | AUTH_REVOCABLE | AUTH_CLAWBACK_ENABLED on issuer...'
    Run-Stellar @('tx', 'new', 'set-options', '--source', 'issuer', '--network', 'testnet', '--set-required', '--set-revocable', '--set-clawback-enabled') | Out-Null
    $issuerAcct = Invoke-RestMethod -Uri "$HorizonUrl/accounts/$($roles['issuer'])"
}
if (-not ($issuerAcct.flags.auth_required -and $issuerAcct.flags.auth_revocable -and $issuerAcct.flags.auth_clawback_enabled)) {
    throw 'Issuer regulated flags verification failed'
}
Write-Host '  Issuer flags verified: auth_required=true, auth_revocable=true, auth_clawback_enabled=true'

# Verify deployer (simulated USDC issuer) does NOT have auth_required
$deployerAcct = Invoke-RestMethod -Uri "$HorizonUrl/accounts/$($roles['deployer'])"
if ($deployerAcct.flags.auth_required) {
    throw 'Deployer account has auth_required set; cannot act as unrestricted simulated USDC issuer'
}

Write-Host '=== [2/7] Build Soroban Contracts ===' -ForegroundColor Cyan
if (-not $SkipBuild) {
    Push-Location $ContractsDir
    try {
        $prevPref = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & stellar contract build
        $bcode = $LASTEXITCODE
        $ErrorActionPreference = $prevPref
        if ($bcode -ne 0) { throw "stellar contract build failed with exit code $bcode" }
    } finally {
        Pop-Location
    }
}

$wasmFiles = @{
    'nav-feed'      = Join-Path $WasmDir 'nav_feed.wasm'
    'oriel-account' = Join-Path $WasmDir 'oriel_account.wasm'
    'oriel-factory' = Join-Path $WasmDir 'oriel_factory.wasm'
    'oriel-market'  = Join-Path $WasmDir 'oriel_market.wasm'
}
$localWasmSha = @{}
foreach ($k in $wasmFiles.Keys) {
    if (-not (Test-Path $wasmFiles[$k])) { throw "Missing WASM: $($wasmFiles[$k])" }
    $localWasmSha[$k] = (Get-FileHash $wasmFiles[$k] -Algorithm SHA256).Hash.ToLower()
    Write-Host "  $k.wasm sha256=$($localWasmSha[$k])"
}

Write-Host '=== [3/7] Ensure Testnet Classic SAC Assets (LB-20) ===' -ForegroundColor Cyan
$fundAssetSpec = "ORSH:$($roles['issuer'])"
$usdcAssetSpec = "USDC:$($roles['deployer'])"
$lookalikeAssetSpec = "ORSH:$($roles['lookalike-issuer'])"

$fundSac = Ensure-SacDeployed -AssetSpec $fundAssetSpec -SourceAlias 'issuer'
$usdcSac = Ensure-SacDeployed -AssetSpec $usdcAssetSpec -SourceAlias 'deployer'
$lookalikeSac = Ensure-SacDeployed -AssetSpec $lookalikeAssetSpec -SourceAlias 'lookalike-issuer'

if ($fundSac.ContractId -eq $lookalikeSac.ContractId) {
    throw 'Fund share SAC and lookalike SAC must have distinct contract IDs'
}
Write-Host "  ORSH (canonical): $($fundSac.ContractId)"
Write-Host "  USDC (simulated): $($usdcSac.ContractId)"
Write-Host "  ORSH (lookalike): $($lookalikeSac.ContractId)"

Write-Host '=== [4/7] Upload Account WASM & Deploy Tier 0 Contracts (LB-21) ===' -ForegroundColor Cyan
$uploadAcct = Run-Stellar @('contract', 'upload', '--wasm', $wasmFiles['oriel-account'], '--source', 'deployer', '--network', 'testnet')
$accountWasmHash = $uploadAcct.Stdout.Trim()
Write-Host "  oriel-account WASM uploaded: $accountWasmHash (tx=$($uploadAcct.TxHash) ledger=$($uploadAcct.Ledger))"

$depFeed = Run-Stellar @(
    'contract', 'deploy',
    '--wasm', $wasmFiles['nav-feed'],
    '--source', 'deployer',
    '--network', 'testnet',
    '--', '--admin', $roles['deployer']
)
$navFeedId = $depFeed.Stdout.Trim()
Write-Host "  nav-feed deployed: $navFeedId (tx=$($depFeed.TxHash) ledger=$($depFeed.Ledger))"

$depFactory = Run-Stellar @(
    'contract', 'deploy',
    '--wasm', $wasmFiles['oriel-factory'],
    '--source', 'deployer',
    '--network', 'testnet',
    '--',
    '--admin', $roles['deployer'],
    '--account_wasm_hash', $accountWasmHash,
    '--stablecoin', $usdcSac.ContractId
)
$factoryId = $depFactory.Stdout.Trim()
Write-Host "  oriel-factory deployed: $factoryId (tx=$($depFactory.TxHash) ledger=$($depFactory.Ledger))"

$marketInitObj = [ordered]@{
    admin      = $roles['deployer']
    factory    = $factoryId
    stablecoin = $usdcSac.ContractId
    collateral = $fundSac.ContractId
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
    'contract', 'deploy',
    '--wasm', $wasmFiles['oriel-market'],
    '--source', 'deployer',
    '--network', 'testnet',
    '--',
    '--init', (Esc-JsonArg $marketInitObj),
    '--params', (Esc-JsonArg $paramsObj)
)
$marketId = $depMarket.Stdout.Trim()
Write-Host "  oriel-market deployed: $marketId (tx=$($depMarket.TxHash) ledger=$($depMarket.Ledger))"

Write-Host '=== [5/7] Bind Factory, Configure NAV Feed, Asset Registry & Liquidator ===' -ForegroundColor Cyan
$bindRes = Run-Stellar @(
    'contract', 'invoke', '--id', $factoryId, '--source', 'deployer', '--network', 'testnet',
    '--', 'bind_market', '--admin', $roles['deployer'], '--market', $marketId
)
Write-Host "  factory.bind_market OK (tx=$($bindRes.TxHash) ledger=$($bindRes.Ledger))"

$pubRes = Run-Stellar @(
    'contract', 'invoke', '--id', $navFeedId, '--source', 'deployer', '--network', 'testnet',
    '--', 'set_publisher', '--admin', $roles['deployer'], '--asset', $fundSac.ContractId,
    '--publisher', $roles['issuer'], '--step_bps', '500'
)
Write-Host "  nav-feed.set_publisher OK (tx=$($pubRes.TxHash) ledger=$($pubRes.Ledger))"

$navInitRes = Run-Stellar @(
    'contract', 'invoke', '--id', $navFeedId, '--source', 'issuer', '--network', 'testnet',
    '--', 'set_nav', '--publisher', $roles['issuer'], '--asset', $fundSac.ContractId,
    '--price', '10000000', '--override_step', 'false'
)
Write-Host "  nav-feed.set_nav(1.0000000) OK (tx=$($navInitRes.TxHash) ledger=$($navInitRes.Ledger))"

$assetCfgObj = [ordered]@{
    token               = $fundSac.ContractId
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
$setAssetRes = Run-Stellar @(
    'contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet',
    '--', 'set_asset', '--admin', $roles['deployer'], '--config', (Esc-JsonArg $assetCfgObj)
)
Write-Host "  market.set_asset(ORSH) OK (tx=$($setAssetRes.TxHash) ledger=$($setAssetRes.Ledger))"

$setLiqRes = Run-Stellar @(
    'contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet',
    '--', 'set_liquidator', '--admin', $roles['deployer'], '--liquidator', $roles['liquidator'], '--allowed', 'true'
)
Write-Host "  market.set_liquidator OK (tx=$($setLiqRes.TxHash) ledger=$($setLiqRes.Ledger))"

# Readback verification
$rbFactory = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet', '--send=no', '--', 'factory')).Stdout.Trim('"')
$rbStable = (Run-Stellar @('contract', 'invoke', '--id', $marketId, '--source', 'deployer', '--network', 'testnet', '--send=no', '--', 'stablecoin')).Stdout.Trim('"')
$rbNav = (Run-Stellar @('contract', 'invoke', '--id', $navFeedId, '--source', 'deployer', '--network', 'testnet', '--send=no', '--', 'get_nav', '--asset', $fundSac.ContractId)).Stdout
if ($rbFactory -ne $factoryId) { throw "Readback mismatch: market.factory()=$rbFactory != $factoryId" }
if ($rbStable -ne $usdcSac.ContractId) { throw "Readback mismatch: market.stablecoin()=$rbStable != $($usdcSac.ContractId)" }
Write-Host "  Readback verified: factory=$rbFactory | stablecoin=$rbStable | nav=$rbNav"

Write-Host '=== [6/7] Generate TypeScript Bindings (packages/contracts-client/) ===' -ForegroundColor Cyan
if (-not $SkipBindings) {
    New-Item -ItemType Directory -Force -Path $BindingsRoot | Out-Null
    $bindingTargets = @(
        @{ Name = 'nav-feed';      Args = @('--network', 'testnet', '--contract-id', $navFeedId) },
        @{ Name = 'oriel-factory'; Args = @('--network', 'testnet', '--contract-id', $factoryId) },
        @{ Name = 'oriel-market';  Args = @('--network', 'testnet', '--contract-id', $marketId) },
        @{ Name = 'oriel-account'; Args = @('--wasm', $wasmFiles['oriel-account']) }
    )
    foreach ($bt in $bindingTargets) {
        $outDir = Join-Path $BindingsRoot $bt.Name
        Write-Host "  Generating bindings -> packages/contracts-client/$($bt.Name)"
        $bArgs = @('contract', 'bindings', 'typescript') + $bt.Args + @('--output-dir', $outDir, '--overwrite')
        Run-Stellar $bArgs | Out-Null
    }
}

Write-Host '=== [7/7] Write deployments/testnet.json ===' -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $DeploymentsDir | Out-Null
$gitCommit = (& git -C $RepoRoot rev-parse HEAD).Trim()
$shortCommit = (& git -C $RepoRoot rev-parse --short HEAD).Trim()
$deployLedger = if ($setLiqRes.Ledger) { $setLiqRes.Ledger } else { [int](Invoke-Rpc -Method 'getLatestLedger').sequence }

$manifest = [ordered]@{
    schemaVersion     = '1.0.0'
    network           = 'testnet'
    networkPassphrase = $ExpectedPassphrase
    protocol          = 30
    rpcUrl            = $RpcUrl
    horizonUrl        = $HorizonUrl
    gitCommit         = $gitCommit
    bindingRevision   = "g2-$shortCommit"
    deployedAt        = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    deploymentLedger  = $deployLedger
    contracts         = [ordered]@{
        'nav-feed'      = [ordered]@{
            contractId        = $navFeedId
            wasmHash          = $localWasmSha['nav-feed']
            deployedLedger    = $depFeed.Ledger
            deployerPublicKey = $roles['deployer']
            deployTxHash      = $depFeed.TxHash
        }
        'oriel-factory' = [ordered]@{
            contractId        = $factoryId
            wasmHash          = $localWasmSha['oriel-factory']
            deployedLedger    = $depFactory.Ledger
            deployerPublicKey = $roles['deployer']
            deployTxHash      = $depFactory.TxHash
        }
        'oriel-market'  = [ordered]@{
            contractId        = $marketId
            wasmHash          = $localWasmSha['oriel-market']
            deployedLedger    = $depMarket.Ledger
            deployerPublicKey = $roles['deployer']
            deployTxHash      = $depMarket.TxHash
        }
    }
    accountTemplate   = [ordered]@{
        wasmHash          = $accountWasmHash
        localWasmSha256   = $localWasmSha['oriel-account']
        factoryContractId = $factoryId
        uploadLedger      = $uploadAcct.Ledger
        uploadTxHash      = $uploadAcct.TxHash
    }
    assets            = [ordered]@{
        fundShare = [ordered]@{
            contractId = $fundSac.ContractId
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
            contractId = $usdcSac.ContractId
            code       = 'USDC'
            issuer     = $roles['deployer']
            decimals   = 7
            simulated  = $true
            kind       = 'sac'
            s6Decision = 'Simulated testnet USDC SAC per INTEGRATIONS.md 3.7 fallback (Circle testnet faucet caps at 20 USDC / 2h vs 2,000,000 USDC demo pool scale).'
        }
        lookalike = [ordered]@{
            contractId = $lookalikeSac.ContractId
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
        bindMarket    = [ordered]@{ hash = $bindRes.TxHash; ledger = $bindRes.Ledger }
        setPublisher  = [ordered]@{ hash = $pubRes.TxHash; ledger = $pubRes.Ledger }
        initialNav    = [ordered]@{ hash = $navInitRes.TxHash; ledger = $navInitRes.Ledger; price = '10000000' }
        setAsset      = [ordered]@{ hash = $setAssetRes.TxHash; ledger = $setAssetRes.Ledger }
        setLiquidator = [ordered]@{ hash = $setLiqRes.TxHash; ledger = $setLiqRes.Ledger }
    }
    params            = $paramsObj
    assetConfig       = $assetCfgObj
}

$manifestPath = Join-Path $DeploymentsDir 'testnet.json'
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 12) + "`n", $utf8NoBom)
Write-Host "Wrote $manifestPath" -ForegroundColor Green
Write-Host '=== Gate G2 Deploy Complete ===' -ForegroundColor Green
