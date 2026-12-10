// The version of what a part may rely on: tags, attributes, CSS, the manifest
// and the payload. A part says which one it was written for (`contract` in its
// manifest; 1 when it says nothing).
//
// Raise `current` when parts gain something new to use. Raise `min` when a
// change stops older parts from working.
export const CONTRACT = { min: 1, current: 2 } as const;
