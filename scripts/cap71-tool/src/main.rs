use ed25519_dalek::{Signer, SigningKey};
use sha2::{Digest, Sha256};
use std::env;
use stellar_strkey::{ed25519, Contract, Strkey};
use stellar_xdr::{
    AccountId, ContractId, ContractIdPreimage, ContractIdPreimageFromAddress, DecoratedSignature,
    DiagnosticEvent, Hash, HashIdPreimage, HashIdPreimageContractId,
    HashIdPreimageSorobanAuthorizationWithAddress, Limits, OperationBody, PublicKey, ReadXdr,
    ScAddress, ScBytes, ScMap, ScMapEntry, ScSymbol, ScVal, ScVec, Signature, SignatureHint,
    SorobanAddressCredentials, SorobanAddressCredentialsWithDelegates, SorobanAuthorizationEntry,
    SorobanCredentials, SorobanDelegateSignature, SorobanTransactionData, TransactionEnvelope,
    TransactionExt, TransactionSignaturePayload, TransactionSignaturePayloadTaggedTransaction,
    Uint256, VecM, WriteXdr,
};

fn parse_signing_key(secret: &str) -> SigningKey {
    let sk = ed25519::PrivateKey::from_string(secret.trim()).expect("invalid Stellar secret key");
    SigningKey::from_bytes(&sk.0)
}

fn parse_sc_address(addr: &str) -> ScAddress {
    match Strkey::from_string(addr.trim()).expect("invalid Stellar address") {
        Strkey::PublicKeyEd25519(pk) => {
            ScAddress::Account(AccountId(PublicKey::PublicKeyTypeEd25519(Uint256(pk.0))))
        }
        Strkey::Contract(Contract(hash)) => ScAddress::Contract(ContractId(Hash(hash))),
        _ => panic!("unsupported Strkey variant"),
    }
}

fn network_id_hash(passphrase: &str) -> Hash {
    let mut hasher = Sha256::new();
    hasher.update(passphrase.as_bytes());
    let digest: [u8; 32] = hasher.finalize().into();
    Hash(digest)
}

fn get_arg(args: &[String], flag: &str) -> String {
    for i in 0..args.len() {
        if args[i] == flag && i + 1 < args.len() {
            return args[i + 1].clone();
        }
    }
    panic!("missing required flag: {}", flag);
}

fn get_opt_arg(args: &[String], flag: &str) -> Option<String> {
    for i in 0..args.len() {
        if args[i] == flag && i + 1 < args.len() {
            return Some(args[i + 1].clone());
        }
    }
    None
}

fn cmd_attach_cap71(args: &[String]) {
    let tx_b64 = get_arg(args, "--tx-xdr");
    let recorded_auth_b64 = get_arg(args, "--recorded-auth-xdr");
    let account_str = get_arg(args, "--account-id");
    let passphrase = get_arg(args, "--network-passphrase");
    let exp_ledger: u32 = get_arg(args, "--expiration-ledger")
        .parse()
        .expect("invalid expiration ledger");
    let mode = get_opt_arg(args, "--mode").unwrap_or_else(|| "owner".to_string());
    let nonce_override: Option<i64> = get_opt_arg(args, "--nonce").map(|s| s.parse().unwrap());
    let delegate_env = get_opt_arg(args, "--delegate-secret-env");

    let mut env_tx = TransactionEnvelope::from_xdr_base64(&tx_b64, Limits::none())
        .expect("invalid tx envelope xdr");
    let recorded_entry =
        SorobanAuthorizationEntry::from_xdr_base64(&recorded_auth_b64, Limits::none())
            .expect("invalid recorded auth entry xdr");

    let account_addr = parse_sc_address(&account_str);
    let nonce = nonce_override.unwrap_or_else(|| match &recorded_entry.credentials {
        SorobanCredentials::Address(c) | SorobanCredentials::AddressV2(c) => c.nonce,
        SorobanCredentials::AddressWithDelegates(c) => c.address_credentials.nonce,
        SorobanCredentials::SourceAccount => 1,
    });

    let root_invocation = recorded_entry.root_invocation.clone();

    // AccountAuth::Delegated encodes as ScVal::Vec([ScVal::Symbol("Delegated")])
    let account_auth_val = ScVal::Vec(Some(ScVec(
        vec![ScVal::Symbol(ScSymbol("Delegated".try_into().unwrap()))]
            .try_into()
            .unwrap(),
    )));

    let preimage = HashIdPreimage::SorobanAuthorizationWithAddress(
        HashIdPreimageSorobanAuthorizationWithAddress {
            network_id: network_id_hash(&passphrase),
            address: account_addr.clone(),
            nonce,
            signature_expiration_ledger: exp_ledger,
            invocation: root_invocation.clone(),
        },
    );
    let preimage_xdr = preimage.to_xdr(Limits::none()).expect("preimage xdr");
    let payload_hash: [u8; 32] = Sha256::digest(&preimage_xdr).into();

    let delegates_vec: Vec<SorobanDelegateSignature> = match mode.as_str() {
        "no-delegates" => vec![],
        "owner" | "wrong-delegate" | "expired" => {
            let env_name = delegate_env.expect("--delegate-secret-env required");
            let secret = env::var(&env_name).expect("delegate secret env var not set");
            let sk = parse_signing_key(&secret);
            let pk_bytes: [u8; 32] = sk.verifying_key().to_bytes();
            let sig_bytes: [u8; 64] = sk.sign(&payload_hash).to_bytes();

            let delegate_addr =
                ScAddress::Account(AccountId(PublicKey::PublicKeyTypeEd25519(Uint256(pk_bytes))));

            // Vec<AccountEd25519Signature> where keys are sorted: "public_key", "signature"
            let sig_map = ScVal::Map(Some(ScMap(
                vec![
                    ScMapEntry {
                        key: ScVal::Symbol(ScSymbol("public_key".try_into().unwrap())),
                        val: ScVal::Bytes(ScBytes(pk_bytes.to_vec().try_into().unwrap())),
                    },
                    ScMapEntry {
                        key: ScVal::Symbol(ScSymbol("signature".try_into().unwrap())),
                        val: ScVal::Bytes(ScBytes(sig_bytes.to_vec().try_into().unwrap())),
                    },
                ]
                .try_into()
                .unwrap(),
            )));
            let delegate_sig_val = ScVal::Vec(Some(ScVec(vec![sig_map].try_into().unwrap())));

            vec![SorobanDelegateSignature {
                address: delegate_addr,
                signature: delegate_sig_val,
                nested_delegates: VecM::default(),
            }]
        }
        other => panic!("unknown mode: {}", other),
    };

    let signed_entry = SorobanAuthorizationEntry {
        credentials: SorobanCredentials::AddressWithDelegates(
            SorobanAddressCredentialsWithDelegates {
                address_credentials: SorobanAddressCredentials {
                    address: account_addr,
                    nonce,
                    signature_expiration_ledger: exp_ledger,
                    signature: account_auth_val,
                },
                delegates: delegates_vec.try_into().unwrap(),
            },
        ),
        root_invocation,
    };

    if let TransactionEnvelope::Tx(ref mut tx_v1) = env_tx {
        let mut ops: Vec<_> = tx_v1.tx.operations.to_vec();
        if let OperationBody::InvokeHostFunction(ref mut invoke) = ops[0].body {
            invoke.auth = vec![signed_entry].try_into().unwrap();
        } else {
            panic!("first op is not InvokeHostFunction");
        }
        tx_v1.tx.operations = ops.try_into().unwrap();
        tx_v1.signatures = VecM::default();
    } else {
        panic!("expected TransactionEnvelope::Tx");
    }

    let out = env_tx.to_xdr_base64(Limits::none()).expect("encode tx");
    println!("{}", out);
}

fn cmd_assemble_sign(args: &[String]) {
    let tx_b64 = get_arg(args, "--tx-xdr");
    let soroban_data_b64 = get_arg(args, "--soroban-data-xdr");
    let min_resource_fee: u32 = get_arg(args, "--min-resource-fee")
        .parse()
        .expect("invalid min-resource-fee");
    let passphrase = get_arg(args, "--network-passphrase");
    let source_env = get_arg(args, "--source-secret-env");

    let mut env_tx = TransactionEnvelope::from_xdr_base64(&tx_b64, Limits::none())
        .expect("invalid tx envelope xdr");
    let soroban_data = SorobanTransactionData::from_xdr_base64(&soroban_data_b64, Limits::none())
        .expect("invalid soroban data xdr");

    let secret = env::var(&source_env).expect("source secret env var not set");
    let sk = parse_signing_key(&secret);
    let pk_bytes: [u8; 32] = sk.verifying_key().to_bytes();

    if let TransactionEnvelope::Tx(ref mut tx_v1) = env_tx {
        tx_v1.tx.ext = TransactionExt::V1(soroban_data);
        tx_v1.tx.fee = 100u32.saturating_add(min_resource_fee).saturating_add(10_000);

        let sig_payload = TransactionSignaturePayload {
            network_id: network_id_hash(&passphrase),
            tagged_transaction: TransactionSignaturePayloadTaggedTransaction::Tx(tx_v1.tx.clone()),
        };
        let payload_xdr = sig_payload.to_xdr(Limits::none()).expect("sig payload xdr");
        let tx_hash: [u8; 32] = Sha256::digest(&payload_xdr).into();
        let sig_bytes: [u8; 64] = sk.sign(&tx_hash).to_bytes();
        let hint: [u8; 4] = pk_bytes[28..32].try_into().unwrap();

        tx_v1.signatures = vec![DecoratedSignature {
            hint: SignatureHint(hint),
            signature: Signature(sig_bytes.to_vec().try_into().unwrap()),
        }]
        .try_into()
        .unwrap();
    } else {
        panic!("expected TransactionEnvelope::Tx");
    }

    let out = env_tx.to_xdr_base64(Limits::none()).expect("encode tx");
    println!("{}", out);
}

fn cmd_predict_address(args: &[String]) {
    let factory_str = get_arg(args, "--factory-id");
    let owner_str = get_arg(args, "--owner");
    let passphrase = get_arg(args, "--network-passphrase");

    let factory_addr = match parse_sc_address(&factory_str) {
        ScAddress::Contract(c) => c,
        _ => panic!("factory must be C-address"),
    };
    let owner_scval = ScVal::Address(parse_sc_address(&owner_str));
    let owner_xdr = owner_scval.to_xdr(Limits::none()).unwrap();
    let salt: [u8; 32] = Sha256::digest(&owner_xdr).into();

    let preimage = HashIdPreimage::ContractId(HashIdPreimageContractId {
        network_id: network_id_hash(&passphrase),
        contract_id_preimage: ContractIdPreimage::Address(ContractIdPreimageFromAddress {
            address: ScAddress::Contract(factory_addr),
            salt: Uint256(salt),
        }),
    });
    let preimage_xdr = preimage.to_xdr(Limits::none()).unwrap();
    let contract_hash: [u8; 32] = Sha256::digest(&preimage_xdr).into();
    let contract_str = Strkey::Contract(Contract(contract_hash)).to_string();
    println!("{}", contract_str);
}

fn cmd_decode_diag(args: &[String]) {
    for b64 in args {
        match DiagnosticEvent::from_xdr_base64(b64, Limits::none()) {
            Ok(ev) => println!("{:?}", ev),
            Err(e) => println!("ERR: {:?}", e),
        }
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        eprintln!("Usage: cap71-tool <attach-cap71|assemble-sign|predict-address|decode-diag> [flags]");
        std::process::exit(1);
    }
    match args[1].as_str() {
        "attach-cap71" => cmd_attach_cap71(&args[2..]),
        "assemble-sign" => cmd_assemble_sign(&args[2..]),
        "predict-address" => cmd_predict_address(&args[2..]),
        "decode-diag" => cmd_decode_diag(&args[2..]),
        other => panic!("unknown subcommand: {}", other),
    }
}
