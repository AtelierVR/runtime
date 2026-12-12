import time from 'time';

/**
 * @export {string} pattern = "{fps} FPS"  Gabarit du texte, `{fps}` = images par seconde.
 * @export {TextMeshProUGUI} result        Composant recevant le texte.
 */
import { pattern, result } from 'nox:exports';

let frameCount = 0;
let elapsedTime = 0;

export function onUpdate() {
    if (!result || !pattern)
        return;

    frameCount++;
    elapsedTime += time.deltaTime;

    if (elapsedTime >= 1.0) {
        const fps = Math.round(frameCount / elapsedTime);
        const text = pattern.replace("{fps}", fps);
        result.text = text;
        frameCount = 0;
        elapsedTime = 0;
    }
}