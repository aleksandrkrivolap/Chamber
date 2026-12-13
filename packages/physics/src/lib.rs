use rapier2d::prelude::*;
use std::cell::RefCell;
use std::collections::BTreeMap;

#[derive(Default)]
struct Arena {
    bodies: RigidBodySet,
    shapes: ColliderSet,
    handles: BTreeMap<u32, RigidBodyHandle>,
    islands: IslandManager,
    broad: BroadPhaseMultiSap,
    narrow: NarrowPhase,
    pipeline: PhysicsPipeline,
    joints: ImpulseJointSet,
    multi: MultibodyJointSet,
    ccd: CCDSolver,
}

thread_local! {
    static WORLD: RefCell<Arena> = RefCell::new(Arena::default());
}

#[no_mangle]
pub extern "C" fn spawn(id: u32, x: f32, z: f32, radius: f32) {
    WORLD.with_borrow_mut(|w| {
        let body = if id >= 10000 {
            RigidBodyBuilder::fixed()
        } else {
            RigidBodyBuilder::dynamic().soft_ccd_prediction(0.3)
        };
        let handle = w
            .bodies
            .insert(body.translation(vector![x, z]).lock_rotations().build());
        w.shapes
            .insert_with_parent(ColliderBuilder::ball(radius).build(), handle, &mut w.bodies);
        w.handles.insert(id, handle);
    });
}

#[no_mangle]
pub extern "C" fn remove(id: u32) {
    WORLD.with_borrow_mut(|w| {
        if let Some(h) = w.handles.remove(&id) {
            w.bodies.remove(
                h,
                &mut w.islands,
                &mut w.shapes,
                &mut w.joints,
                &mut w.multi,
                true,
            );
        }
    });
}

#[no_mangle]
pub extern "C" fn steer(id: u32, x: f32, z: f32) {
    WORLD.with_borrow_mut(|w| {
        let body = &mut w.bodies[w.handles[&id]];
        let v = vector![x, z] - body.translation();
        body.set_linvel(v.cap_magnitude(0.3) * 30.0, true);
    });
}

#[no_mangle]
pub extern "C" fn scale_speed(id: u32, factor: f32) {
    WORLD.with_borrow_mut(|w| {
        let body = &mut w.bodies[w.handles[&id]];
        body.set_linvel(*body.linvel() * factor.clamp(0.6, 1.4), true);
    });
}

#[no_mangle]
pub extern "C" fn tick() {
    WORLD.with_borrow_mut(|w| {
        let params = IntegrationParameters {
            dt: 1.0 / 30.0,
            normalized_prediction_distance: 0.3,
            ..Default::default()
        };
        w.pipeline.step(
            &vector![0.0, 0.0],
            &params,
            &mut w.islands,
            &mut w.broad,
            &mut w.narrow,
            &mut w.bodies,
            &mut w.shapes,
            &mut w.joints,
            &mut w.multi,
            &mut w.ccd,
            None,
            &(),
            &(),
        );
        for body in w
            .bodies
            .iter_mut()
            .map(|(_, b)| b)
            .filter(|b| b.is_dynamic())
        {
            let pos = body.translation().map(|v| v.clamp(-47.0, 47.0));
            body.set_translation(pos, true);
        }
    });
}

#[no_mangle]
pub extern "C" fn coord(id: u32, axis: usize) -> f32 {
    WORLD.with_borrow(|w| w.bodies[w.handles[&id]].translation()[axis])
}
