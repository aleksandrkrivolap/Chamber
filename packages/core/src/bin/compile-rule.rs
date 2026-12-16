use std::io::{stdin, Read};
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut source = String::new();
    stdin().take(32769).read_to_string(&mut source)?;
    if source.len() > 32768 {
        return Err("rule source exceeds 32 KiB".into());
    }
    let bytes = wat::parse_str(&source)?;
    let hex = bytes.iter().map(|b| format!("{b:02x}")).collect::<String>();
    chamber_core::extension::run(&hex, (0, 0, 0, 0, 0))
        .ok_or("invalid or over-budget SDK 4 program")?;
    println!("{hex}");
    Ok(())
}
