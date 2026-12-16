//! Server-authoritative transitions shared by native and Worker hosts.
pub mod extension;
pub mod rules;
pub mod sim;
use serde_json::{json, Value};

pub fn dispatch(input: &[u8]) -> Option<Value> {
    let mut value: Value = serde_json::from_slice(input).ok()?;
    match value["op"].as_str()? {
        "motion" => serde_json::to_value(
            serde_json::from_value::<sim::Motion>(value.take())
                .ok()?
                .step(),
        )
        .ok(),
        "race" => {
            let mut input = serde_json::from_value::<sim::Tick>(value.take()).ok()?;
            let winner = input.race.step(&mut input.rows);
            Some(json!({"winner":winner,"rows":input.rows}))
        }
        "check" => extension::run(value["program"].as_str()?, (0, 0, 0, 0, 0)).map(|_| json!(true)),
        "apply" => serde_json::to_value(
            serde_json::from_value::<rules::Transition>(value.take())
                .ok()?
                .apply()?,
        )
        .ok(),
        _ => None,
    }
}

#[cfg(target_arch = "wasm32")]
mod abi {
    use std::cell::RefCell;
    const LIMIT: usize = 128 * 1024;
    thread_local! {static BUFFER:RefCell<Vec<u8>>=RefCell::new(vec![0;LIMIT]);}
    #[no_mangle]
    pub extern "C" fn buffer() -> *mut u8 {
        BUFFER.with_borrow_mut(|b| b.as_mut_ptr())
    }
    #[no_mangle]
    pub extern "C" fn invoke(n: usize) -> usize {
        BUFFER.with_borrow_mut(|b| {
            if n > LIMIT {
                return 0;
            }
            let Some(output) = super::dispatch(&b[..n]) else {
                return 0;
            };
            let Ok(result) = serde_json::to_vec(&output) else {
                return 0;
            };
            if result.len() > LIMIT {
                return 0;
            }
            b[..result.len()].copy_from_slice(&result);
            result.len()
        })
    }
}
