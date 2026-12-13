export const defaults = { sky: 'original', speed: 100, landmark: 'crystal', count: 0, color: '#ff682e' };
export const schema = {
  type:'object', additionalProperties:false, required:Object.keys(defaults),
  properties:{
    sky:{type:'string',enum:['original','dawn','twilight','midnight','ice']},
    speed:{type:'integer',minimum:60,maximum:140},
    landmark:{type:'string',enum:['crystal','pine','tower','arch']},
    count:{type:'integer',minimum:0,maximum:32},
    color:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'},
  },
};
export function validManifest(value) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== schema.required.length) return false;
  return Object.entries(schema.properties).every(([key, spec]) => {
    const v = value[key];
    if (spec.type === 'integer') return Number.isInteger(v) && v >= spec.minimum && v <= spec.maximum;
    return typeof v === 'string' && (spec.enum ? spec.enum.includes(v) : new RegExp(spec.pattern).test(v));
  });
}
