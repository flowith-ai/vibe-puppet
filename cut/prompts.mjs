// Nano Banana 3 prompts that cut one character picture into Live2D-style parts.
// Each part is one edit of the master picture with a transparent background, same canvas and framing,
// with the parts hidden behind other things painted in (what makes a rig look right when it moves).

const KEEP = 'Output the same canvas size and framing as the input picture. Keep every remaining pixel exactly where it is: same position, scale, angle, line weight, colours and style. Do not redraw, restyle, move or resize anything. Paint in any part of it that is hidden behind other things so it is complete. Everything else must be fully transparent.';

export const MASTER = desc => `${desc}. Upper-body character portrait for a Live2D-style rig: facing the viewer straight on, symmetrical pose, eyes open looking at the viewer, mouth closed and relaxed, shoulders level, arms down, bangs not covering the eyes, whole head and hair visible with space above, character centred, head in the upper third. Plain flat very light grey background, no props, no text, no frame. Clean high-quality illustration with crisp line art.`;

export const PARTS = {
  back_hair: `Keep only the hair that is behind the head and the body (the back hair): remove the face, ears, neck, body, clothes, bangs and the side locks in front. Paint in the back hair hidden behind the head and shoulders so it is one complete shape. ${KEEP}`,
  body: `Keep only the neck, shoulders, chest, arms and clothes. Remove the head, the face and all of the hair. Paint in the neck and collar where hair covered them. ${KEEP}`,
  face_base: `Keep only the bare head: face skin, ears, nose and cheek blush. Remove all hair, the eyes, eyelashes, eyebrows and the mouth, and paint plain skin with matching shading where they were, so the face is blank apart from the nose. Paint in the forehead and the sides of the face that the hair covered. ${KEEP}`,
  eye_whites: `Keep only the whites of both eyes (the sclera) as two complete shapes. Remove the irises, pupils, eyelashes, eyelids and everything else. ${KEEP}`,
  irises: `Keep only the two irises with their pupils and highlights. Paint each iris as a complete circle, including the parts the eyelids hide. Remove the eye whites, eyelashes and everything else. ${KEEP}`,
  lashes: `Keep only the eye outlines of both eyes: the upper eyelid lines with their eyelashes and the lower lash lines. Remove the eye whites, irises and everything else. ${KEEP}`,
  eyes_closed: `Show only both eyes closed, drawn in this character's own line style: just the closed eyelid lines with their lashes, at the same place and size as the open eyes. Nothing else: no face, no hair. ${KEEP}`,
  brows: `Keep only the two eyebrows. Remove everything else. ${KEEP}`,
  mouth_X: `Keep only the mouth, closed and relaxed as it is. Remove everything else. ${KEEP}`,
  mouth_A: `Show only this character's mouth, wide open as when saying "ah", with the inside of the mouth and the tongue, drawn in the character's style at the same place and width as the mouth now. Nothing else: no face. ${KEEP}`,
  mouth_I: `Show only this character's mouth spread wide as when saying "ee", teeth showing slightly, drawn in the character's style at the same place as the mouth now. Nothing else: no face. ${KEEP}`,
  mouth_U: `Show only this character's mouth small and rounded as when saying "oo", drawn in the character's style at the same place as the mouth now. Nothing else: no face. ${KEEP}`,
  mouth_E: `Show only this character's mouth half open as when saying "eh", drawn in the character's style at the same place as the mouth now. Nothing else: no face. ${KEEP}`,
  mouth_O: `Show only this character's mouth open and round as when saying "oh", drawn in the character's style at the same place as the mouth now. Nothing else: no face. ${KEEP}`,
  front_hair: `Keep only the hair in front of the face: the bangs, the side locks and any strands falling in front of the shoulders, with hair accessories. Remove the face, the back hair, the body and everything else. ${KEEP}`,
};

// scene: an empty background split into depth layers for parallax
export const SCENE = desc => `${desc}. Empty scene with no people or characters, vertical 9:16 composition, cinematic lighting, rich depth with a clear foreground, middle ground and far background, high detail.`;
export const SCENE_LAYERS = {
  far: `Keep only the far background (sky and distant scenery). Paint in everything hidden behind nearer things so it is complete. Remove the middle ground and the foreground. ${KEEP}`,
  mid: `Keep only the middle ground (the main buildings, trees or objects at middle distance). Paint in what nearer objects hide. Remove the far background and the foreground. ${KEEP}`,
  near: `Keep only the nearest foreground objects at the edges of the picture. Remove the middle ground and the background. ${KEEP}`,
};
