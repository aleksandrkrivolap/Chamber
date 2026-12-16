;; Increment private season points (10) and the room's completed races (1).
(module
 (func (export "step") (param i32 i32 i32 i32 i32) (result i64)
    local.get 1 i32.const 10 i32.add i64.extend_i32_u
    i64.const 32 i64.shl
    local.get 2 i32.const 1 i32.add i64.extend_i32_u i64.or))
