use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub type Bag = BTreeMap<String, u32>;
#[derive(Default, Clone, Serialize, Deserialize, Debug)]
#[serde(default)]
pub struct Player {
    pub xp: u32,
    pub inventory: Bag,
    pub until: BTreeMap<String, u64>,
    pub completed: BTreeMap<String, bool>,
}
#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Rule {
    pub cost: Bag,
    pub give: Bag,
    pub shared: Bag,
    pub requires_shared: Bag,
    pub spend_shared: Bag,
    pub limit_shared: Bag,
    pub requires_xp: u32,
    pub xp: u32,
    pub cooldown_ms: Option<u64>,
    pub once: bool,
    pub near: Option<[f64; 3]>,
}
pub fn valid_key(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 32
        && s.as_bytes()[0].is_ascii_lowercase()
        && s != "constructor"
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}
impl Rule {
    pub fn valid(&self) -> bool {
        [
            &self.cost,
            &self.give,
            &self.shared,
            &self.requires_shared,
            &self.spend_shared,
            &self.limit_shared,
        ]
        .iter()
        .all(|m| {
            m.len() <= 16
                && m.iter()
                    .all(|(k, v)| valid_key(k) && (1..=1000000).contains(v))
        }) && self.xp <= 1000000
            && self.requires_xp <= 1000000000
            && self
                .cooldown_ms
                .is_none_or(|ms| (250..=86400000).contains(&ms))
            && self
                .near
                .is_none_or(|v| v[2] > 0. && v.iter().all(|n| n.abs() <= 54.))
    }
}
fn change(bag: &mut Bag, take: &Bag, give: &Bag) -> Option<()> {
    for (k, n) in take {
        let left = bag.get(k)?.checked_sub(*n)?;
        if left == 0 {
            bag.remove(k);
        } else {
            bag.insert(k.clone(), left);
        }
    }
    for (k, n) in give {
        let v = bag.entry(k.clone()).or_default();
        *v = v.checked_add(*n)?;
        if *v > 1000000000 {
            return None;
        }
    }
    (bag.len() <= 128).then_some(())
}

#[derive(Deserialize)]
pub struct Transition {
    pub player: Player,
    pub shared: Bag,
    pub rule: Rule,
    pub name: Option<String>,
    pub now: u64,
    #[serde(default)]
    pub program: Option<String>,
    #[serde(default)]
    pub position: Option<[f64; 2]>,
}
#[derive(Serialize, Debug)]
pub struct Output {
    pub player: Player,
    pub shared: Bag,
}
impl Transition {
    pub fn apply(self) -> Option<Output> {
        let Self {
            mut player,
            mut shared,
            rule: r,
            name,
            now,
            program,
            position,
        } = self;
        if !r.valid()
            || player.xp < r.requires_xp
            || r.requires_shared
                .iter()
                .any(|(k, n)| shared.get(k).unwrap_or(&0) < n)
        {
            return None;
        }
        if let Some(k) = &name {
            if !valid_key(k)
                || player.completed.contains_key(k)
                || player.until.get(k).is_some_and(|t| *t > now)
            {
                return None;
            }
            player.until.retain(|_, t| *t > now);
            if r.once {
                player.completed.insert(k.clone(), true);
            } else {
                player
                    .until
                    .insert(k.clone(), now.checked_add(r.cooldown_ms.unwrap_or(1000))?);
            }
            if player.completed.len() > 128 || player.until.len() > 128 {
                return None;
            }
        }
        if let Some(code) = program {
            let [x, z] = position?;
            let args = (
                player.xp as i32,
                *player.inventory.get("score").unwrap_or(&0) as i32,
                *shared.get("score").unwrap_or(&0) as i32,
                (x * 100.).round() as i32,
                (z * 100.).round() as i32,
            );
            let result = crate::extension::run(&code, args)?;
            if result < 0 {
                return None;
            }
            let local = (result as u64 >> 32) as u32;
            let team = result as u32;
            if local > 1000000000 || team > 1000000000 {
                return None;
            }
            player.inventory.insert("score".into(), local);
            shared.insert("score".into(), team);
        }
        change(&mut player.inventory, &r.cost, &r.give)?;
        change(&mut shared, &r.spend_shared, &r.shared)?;
        if r.limit_shared
            .iter()
            .any(|(k, n)| shared.get(k).unwrap_or(&0) > n)
        {
            return None;
        }
        player.xp = player.xp.saturating_add(r.xp).min(1000000000);
        Some(Output { player, shared })
    }
}
