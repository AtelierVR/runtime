import { transform, rigidbody } from 'behaviour';
import { Vector3, Quaternion } from 'unity';
import time from 'time';

/**
 * @export {Transform} target    Cible suivie.
 * @export {number} distance     Distance de maintien.
 * @export {number} speed        Vitesse d'approche.
 */
import { target, distance, speed } from 'nox:exports';

export function onAwake() {
    reset();
}

function reset() {
    if (!target) return;
    transform.position = target.position;
    if (!rigidbody) return;
    rigidbody.linearVelocity = Vector3.from(0, 0, 0);
    rigidbody.angularVelocity = Vector3.from(0, 0, 0);
}

export function onUpdate() {
    const step = time.deltaTime * speed;
    const spin = Quaternion.euler(-step, step, -step);
    const current = transform.rotation;
    if (current) transform.rotation = Quaternion.multiply(current, spin);

    if (!target) return;
    const dis = Vector3.distance(transform.position, target.position);
    if (dis > distance) reset();
}