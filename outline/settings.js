// What the debug panel can change
export const settings = {
  object: 'asterisk',
  size: 0.076, // of the text, in units of the shape
  spacing: 0, // between the letters, in ems
  flow: 1, // ems per second
  weight: 700,
  width: 'semi-expanded',
  hidden: 0, // size of the letters behind the shape, 1 to see through it
  zoom: 0.33, // of the shape, in smallest sides of the screen
  distance: 6, // from the eye to the shape, closer for more perspective
  spin: 0.22, // radians per second, when nobody drags
  duration: 1.5, // seconds, from a shape to the next
  delay: 0.35, // of the last letter to leave, as a part of the duration
  bend: 0.7, // of the way of the letters
  ink: '#000000',
  grey: '#f0f0f0',
  yellow: '#e1ff00',
}
