/** One sentence for every step a job goes through, for people who wonder what takes so long. */
const EXPLANATIONS: Record<string, string> = {
  Queued: 'Another job is running. This one starts by itself when its turn comes',
  'Writing the prompt': 'Turning your request into shape, materials and small touches',
  'Starting the generation engine': 'On the first job the engine can take a minute to wake up',
  'Loading the image model': 'The painter is settling into the graphics card memory',
  'Reading the prompt': 'The painter is reading the description',
  'Removing the background': 'Separating the object from its background',
  'Finding the camera angle': 'Working out the angle the picture is seen from',
  'Studying the picture': 'Guessing the hidden back side from the front',
  'Rough shape': 'The first mass is rising out of the clay',
  Shape: 'Carving the mass until the parts stand out',
  'Fine detail': 'Working in the folds, edges and hollows',
  'Extracting the surface': 'Pulling the outer shell out of the volume',
  'Remeshing the surface': 'Weaving the shell into a clean mesh',
  'Reducing polygons': 'Reducing triangles so it runs smoothly in a game',
  'UV unwrapping': 'Flattening the surface so it can be painted on',
  Colours: 'Painting the model',
  'Baking the texture': 'Baking color, relief and shading into images',
  'Baking the normal map': 'Baking color, relief and shading into images',
  'Baking the shading': 'Baking color, relief and shading into images',
  'Cleaning up': 'Removing inner faces and floating bits, setting the base on the ground',
  'Rigging the skeleton': 'Fitting the bones and transferring walking and running',
  'Rendering the preview': 'Turning the model and taking its pictures',
  'Comparing with the design': 'Claude is looking at the model side by side with the design',
  'Checking the result': 'Claude is looking at the model side by side with the design',
  'Modelling with code': 'Claude is rebuilding the object piece by piece',
  'Fixing the model': 'Claude is rebuilding the object piece by piece',
  'Assembling the parts': 'Claude is rebuilding the object piece by piece',
};

/** Drawing takes the longest, so its sentence changes along the way. */
const DRAWING = [
  'The first patches of color are landing on the blank canvas',
  'The main shape is falling into place',
  'Light and shadow are settling in',
  'Edges and small details are being worked in',
] as const;
const DRAWING_START = 0.15;
const DRAWING_LENGTH = 0.8;

export const ALL_EXPLANATIONS = [...Object.values(EXPLANATIONS), ...DRAWING];

export function explainStep(step: string, progress: number): string {
  // "Drawing (2/3)" and "Fixing the model (round 2)" carry a counter.
  const name = step.replace(/ \(.*\)$/, '');
  if (name === 'Drawing') {
    const part = Math.floor(((progress - DRAWING_START) / DRAWING_LENGTH) * DRAWING.length);
    return DRAWING[Math.min(DRAWING.length - 1, Math.max(0, part))] ?? DRAWING[0];
  }
  return EXPLANATIONS[name.startsWith('Waiting') ? 'Queued' : name] ?? '';
}
