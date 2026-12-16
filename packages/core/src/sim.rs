use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct Motion {
    pub x: f64,
    pub z: f64,
    pub target: Option<[f64; 2]>,
    pub runner: bool,
    pub elapsed: f64,
    pub dt: f64,
    #[serde(default)]
    pub result: Option<String>,
}
impl Motion {
    pub fn step(mut self) -> Self {
        if let Some([x, z]) = self.target {
            let dx = x - self.x;
            let dz = z - self.z;
            let duration = if self.runner {
                (dx.abs() / 17.).max(dz.abs() / 23.)
            } else {
                dx.hypot(dz) / 9.
            };
            let amount = if duration > self.dt {
                self.dt / duration
            } else {
                1.
            };
            self.x += dx * amount;
            self.z += dz * amount;
            if amount == 1. {
                self.target = None;
            }
        }
        if self.runner {
            for i in 0..9 {
                let lane = (i / 3) as f64;
                let offset = (i % 3) as f64 * 26. + lane * 9.;
                let speed = 12. + (i % 3) as f64 * 1.8 + lane * 0.7;
                let x = (lane - 1.) * 4.8 + (self.elapsed * 0.82 + i as f64).sin() * 0.18;
                let z = (self.elapsed * speed) % (184. + offset) - 92. - offset;
                if (self.x - x).hypot(self.z - z) < 2.07 {
                    self.result = Some("reset".into());
                    return self;
                }
            }
            if self.z <= -82. {
                self.result = Some("finish".into())
            }
        }
        self
    }
}
#[derive(Deserialize, Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Race {
    pub gates: Vec<[f64; 2]>,
    pub countdown_ms: u64,
}
impl Race {
    pub fn valid(&self) -> bool {
        (1000..=5000).contains(&self.countdown_ms)
            && (2..=24).contains(&self.gates.len())
            && self.gates.iter().flatten().all(|n| n.abs() <= 9.)
            && self
                .gates
                .windows(2)
                .all(|g| (g[0][0] - g[1][0]).hypot(g[0][1] - g[1][1]) >= 3.)
    }
    // Preserve ready order: a tie awards exactly one finish.
    pub fn step(&self, rows: &mut [(u64, usize, f64, f64)]) -> Option<u64> {
        for (id, n, x, z) in rows {
            let [a, b] = *self.gates.get(*n)?;
            if (*x - a).hypot(*z - b) <= 1.25 {
                *n += 1;
                if *n == self.gates.len() {
                    return Some(*id);
                }
            }
        }
        None
    }
}
#[derive(Deserialize)]
pub struct Tick {
    pub race: Race,
    pub rows: Vec<(u64, usize, f64, f64)>,
}
