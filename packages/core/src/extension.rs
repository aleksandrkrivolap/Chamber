//! A pure integer transition. No imported functions, memory, globals, tables,
//! start functions or data segments. Fresh fuel and stack on every invocation.
use wasmi::{Config, Engine, Linker, Module, Store};
use wasmparser::{Parser, Payload};
pub type Args = (i32, i32, i32, i32, i32);

pub fn run(hex: &str, args: Args) -> Option<i64> {
    if hex.len() > 8192 || !hex.len().is_multiple_of(2) || !hex.is_ascii() {
        return None;
    }
    let bytes = (0..hex.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).ok())
        .collect::<Option<Vec<_>>>()?;
    for section in Parser::new(0).parse_all(&bytes) {
        match section.ok()? {
            Payload::Version { .. }
            | Payload::End(_)
            | Payload::CustomSection(_)
            | Payload::CodeSectionStart { .. } => {}
            Payload::TypeSection(s) if s.count() <= 16 => {}
            Payload::FunctionSection(s) if s.count() <= 16 => {}
            Payload::ExportSection(s) if s.count() == 1 => {}
            Payload::CodeSectionEntry(body) => {
                let mut count = 0u32;
                for entry in body.get_locals_reader().ok()? {
                    count = count.checked_add(entry.ok()?.0)?;
                }
                if count > 64 {
                    return None;
                }
            }
            _ => return None,
        }
    }
    let mut config = Config::default();
    config
        .consume_fuel(true)
        .floats(false)
        .set_max_recursion_depth(16)
        .set_min_stack_height(1024)
        .set_max_stack_height(16384);
    let engine = Engine::new(&config);
    let module = Module::new(&engine, bytes).ok()?;
    let mut store = Store::new(&engine, ());
    store.set_fuel(10000).ok()?;
    let instance = Linker::new(&engine)
        .instantiate_and_start(&mut store, &module)
        .ok()?;
    let function = instance.get_typed_func::<Args, i64>(&store, "step").ok()?;
    function.call(&mut store, args).ok()
}
#[cfg(test)]
mod tests {
    use super::*;
    fn invoke(extra: &str, body: &str) -> Option<i64> {
        let bytes=wat::parse_str(format!("(module {extra} (func (export \"step\") (param i32 i32 i32 i32 i32) (result i64) {body}))")).unwrap();
        run(
            &bytes.iter().map(|b| format!("{b:02x}")).collect::<String>(),
            (1, 2, 3, 4, 5),
        )
    }
    #[test]
    fn limits() {
        assert_eq!(invoke("", "local.get 2 i64.extend_i32_u"), Some(3));
        for extra in [
            "(memory 1)",
            "(import \"env\" \"call\" (func))",
            "(global i32 (i32.const 0))",
            "(table 1 funcref)",
        ] {
            assert_eq!(invoke(extra, "i64.const 1"), None);
        }
        assert_eq!(invoke("", "(loop br 0) i64.const 1"), None);
        assert_eq!(invoke("", "unreachable"), None);
    }
}
