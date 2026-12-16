use std::io::{stdin, BufRead};
fn main() {
    for line in stdin().lock().lines().map_while(Result::ok) {
        println!(
            "{}",
            chamber_core::dispatch(line.as_bytes()).unwrap_or_default()
        )
    }
}
