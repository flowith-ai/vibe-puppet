// Nano Banana 3 prompts that cut one character picture into Live2D-style parts.
// Each part is one edit of the master picture with a transparent background, same canvas and framing,
// with the parts hidden behind other things painted in (what makes a rig look right when it moves).

const KEEP = 'Output the same canvas size and framing as the input picture. Keep every remaining pixel exactly where it is: same position, scale, angle, line weight, colours and style. Do not redraw, restyle, move or resize anything. Paint in any part of it that is hidden behind other things so it is complete. Everything else must be fully transparent.';

// The look is the whole point: ask for finished key-visual quality and real lighting, not a flat model sheet.
export const LOOK = 'Premium key-visual quality, like the splash art of a top-tier character game: refined clean line art, rich soft cel shading with painterly gradients, detailed fabric, hair strands and accessories, glossy layered eye highlights. Cinematic lighting with a clear key light, a strong coloured rim light outlining the hair and shoulders, and subtle bloom on the highlights. A harmonious, saturated but elegant colour palette.';
export const MASTER = (desc, look = LOOK, bg = 'Plain flat very light grey background') => `${desc}. ${look} Upper-body portrait from the waist up for a Live2D-style rig: facing the viewer straight on, head upright and level, eyes open looking at the viewer, mouth closed, shoulders level, arms relaxed down at the sides, hands out of frame, bangs not covering the eyes, the whole head and hair visible with space above, centred, head in the upper third. ${bg}, no props, no text, no logo, no frame.`;

export const PARTS = {
  back_hair: `Keep only the hair that is behind the head and the body (the back hair): remove the face, ears, neck, body, clothes, bangs and the side locks in front. Paint in the back hair hidden behind the head and shoulders so it is one complete shape. ${KEEP}`,
  body: `Keep only the neck, shoulders, chest, arms and clothes. Remove the head, the face and all of the hair. Paint in the neck and collar where hair covered them. ${KEEP}`,
  face_base: `Keep only the bare head: face skin, ears, nose and cheek blush, at exactly the same size and position: the chin, the jaw line and the ears stay exactly where they are in the input. Remove all hair, the eyes, eyelashes, eyebrows and the mouth, and paint plain skin with matching shading where they were, so the face is blank apart from the nose. Paint in the forehead and the sides of the face that the hair covered. ${KEEP}`,
  eye_whites: `Keep only the whites of both eyes (the sclera) as two complete shapes. Remove the irises, pupils, eyelashes, eyelids and everything else. ${KEEP}`,
  irises: `Keep only the two irises with their pupils and highlights. Paint each iris as a complete circle, including the parts the eyelids hide. Remove the eye whites, eyelashes and everything else. ${KEEP}`,
  lashes: `Keep only the eye outlines of both eyes: the upper eyelid lines with their eyelashes and the lower lash lines. Remove the eye whites, irises and everything else. ${KEEP}`,
  eyes_closed: `Show only both eyes closed, drawn in this character's own line style: just the closed eyelid lines with their lashes, at the same place and size as the open eyes. Nothing else: no face, no hair. ${KEEP}`,
  brows: `Keep only the two eyebrows. Remove everything else. ${KEEP}`,
  mouth_X: `Keep only the mouth, closed and relaxed as it is. Remove everything else. ${KEEP}`,
  // lip-sync stretches ONE open mouth continuously (runtime/puppet.js), so it must be just the mouth: no skin, no chin
  mouth_A: `Show only this character's mouth open as in the middle of talking: clearly open, about half as tall as it is wide, with the inside of the mouth, the edge of the upper teeth and the tongue, drawn in the character's own style, centred where the mouth is now and about as wide as it. Only the lips and the inside of the mouth: no skin around it, no chin, no nose, no face. ${KEEP}`,
  mouth_O: `Show only this character's mouth open and rounded as when saying "oh", drawn in the character's own style, centred where the mouth is now. Only the lips and the inside of the mouth: no skin around it, no chin, no face. ${KEEP}`,
  eyes_happy: `Show only both eyes closed in a happy smile, drawn as upward-curved arcs (like ^ ^) with their eyelashes, in this character's own line style, at the same place and size as the open eyes. Nothing else: no face, no hair. ${KEEP}`,
  front_hair: `Keep only the hair in front of the face: the bangs, the side locks and any strands falling in front of the shoulders, with hair accessories. Remove the face, the back hair, the body and everything else. ${KEEP}`,
};

// Optional parts for characters that have them (cut.mjs --extra wings,halo): each gets its own layer and its own motion
// (wings open and close slowly about their root, a halo floats and changes colour with the mood), and the other
// parts are told to leave it out.
export const EXTRA = {
  wings: { what: 'the wings', prompt: `Keep only the wings: remove the person, the head, the hair, the arms, the clothes, any halo and everything else. Every wing and every lobe of every wing stays, the upper and the lower ones, each at its full size and shape with its own edge, veins, markings and colours. Paint in the parts of the wings hidden behind the body, the arms, the clothes and the hair so every wing and every lobe is complete up to its root. ${KEEP}` },
  // the whole ring, hidden parts painted in: the rig decides what shows at rest (cut/lock.mjs); a halo that floats
  // or passes behind the head needs the rest of it when it moves
  halo: { what: 'the floating halo above the head', prompt: `Keep only the floating halo above or around the head, with its candles, flames, smoke and anything sitting on it. Paint in the parts of it hidden behind the head and the hair so the ring is one complete, closed ring, drawn exactly like its visible parts (the same rails, tick marks, gold and line weight). Remove the person, the face, the hair, the wings and everything else. ${KEEP}` },
  head_wings: { what: 'the small wings growing from behind the ears', prompt: `Keep only the small wings growing from behind the ears (the head wings), both of them, each one complete: paint in the parts hidden behind the hair and the ears. Remove the face, the ears, the hair, the halo and everything else. ${KEEP}` },
  // a variant of a part, not a part of its own (others are not told to leave it out): the wings with the eyes drawn
  // on them shut, for wing eyes that open (build-rig cuts each eye out of it)
  wings_shut: { variant: true, what: 'the wings with their eyes closed', prompt: `Keep only the wings: remove the person, the head, the hair, the arms, the clothes, any halo and everything else, and paint in the parts of the wings hidden behind them so every wing is complete. Every eye drawn on the wings is now closed: in place of each open eye, a closed eyelid drawn in the same style, colours and line work, at the same place and size, its lashes along the closed lid; everything else on the wings exactly the same. ${KEEP}` },
  third_eye: { what: 'the eye or mark in the middle of the forehead', prompt: `Keep only the eye or glowing mark in the middle of the forehead, with its own glow. Remove the face, the hair and everything else. Output the same canvas size and framing as the input picture; keep every remaining pixel exactly where it is, same position, scale, colours and style. Everything else must be fully transparent.` },
};
// the base parts with the extras taken out of them
export function partsWith(extras = []) {
  const ex = extras.filter(e => EXTRA[e]), sep = ex.filter(e => !EXTRA[e].variant);
  if (!ex.length) return PARTS;
  const also = sep.length ? ` Also remove ${sep.map(e => EXTRA[e].what).join(' and ')}: they are separate parts.` : '';
  return { ...Object.fromEntries(Object.entries(PARTS).map(([k, v]) => [k, v + also])), ...Object.fromEntries(ex.map(e => [e, EXTRA[e].prompt])) };
}

// scene: an empty background split into depth layers for parallax
export const SCENE = desc => `${desc}. Empty scene with no people or characters, vertical 9:16 composition, cinematic lighting, rich depth with a clear foreground, middle ground and far background, high detail.`;
export const SCENE_LAYERS = {
  far: `Keep only the far background (sky and distant scenery). Paint in everything hidden behind nearer things so it is complete. Remove the middle ground and the foreground. ${KEEP}`,
  mid: `Keep only the middle ground (the main buildings, trees or objects at middle distance). Paint in what nearer objects hide. Remove the far background and the foreground. ${KEEP}`,
  near: `Keep only the nearest foreground objects at the edges of the picture. Remove the middle ground and the background. ${KEEP}`,
};
