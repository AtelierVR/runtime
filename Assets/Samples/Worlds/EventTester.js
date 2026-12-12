import console from 'console';
import { emit } from 'network';
import { crc64 } from 'hashing';
import { id } from 'behaviour';
import Buffer from 'buffer';

/**
 * @export {TextMeshProUGUI} result  Dernière valeur reçue affichée.
 * @export {string} listen            Événement réseau écouté.
 */
import { result, listen } from 'nox:exports';

export function onClick() {
    const rng = Math.random().toString(36).substr(2, 8);
    const text = id + ":" + rng;
    result.text = text;
    const utf8 = Buffer.from(text, "utf8");
    emit(listen, utf8);
}

export function onEvent(key, raw, sender) {
    if (key !== crc64(listen)) 
        return;
    console.log(raw);
    const message = Buffer.from(raw).toString("utf8");
    result.text = message;
}

