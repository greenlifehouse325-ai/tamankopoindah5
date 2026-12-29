import cameras from 'virtual:tki-rooms';

// Camera locations and their targets in the local coordinates of each floor (metres).
type Spot = [string, number, number, number, number, number];
type Plan = [number,number,...Spot[]];
const plans: Record<string, Plan> = {
  floor1:[7,7.12,['Keluarga',3.33,1.89,.87,2.07,.185],['Makan',3.62,3.47,1.37,4.67,.094],['Dapur',2.61,4.84,.82,6.62,.164],['Kamar',4.39,2.62,6.1,1.14,.29]],
  floor2:[7,8,['Utama',3.39,3.27,1.13,1.82,.27],['Anak',4.57,3.24,6.16,1.68,.31],['Meja belajar',5.38,2.94,4.27,1.33,.21]],
  'elara-1':[6,9,['Keluarga',.88,3.04,2.57,2.79,.26],['Makan',.93,3.38,1.64,5.17,.28],['Dapur',2.57,5.68,.97,7.07,.24],['Kamar',3.46,3.34,5.02,1.43,.29]],
  'calista-1':[6,6,['Keluarga',.92,.52,2.41,1.92,.29],['Makan',2.68,2.62,.6,3.68,.19],['Dapur',2.43,3.57,1.06,5.73,.19],['Kamar',3.28,3.92,5.31,4.89,.34]],
  'calista-2':[6,7,['Utama',2.65,2.814,1.11,1.33,.27],['Anak',3.32,4.97,5.22,5.97,.29]],
  'peony-1':[7,7,['Keluarga',3.18,2.93,.62,1.44,.27],['Makan',3.73,2.99,1.86,4.04,.24],['Dapur',2.89,4.29,.79,5.02,.15],['Kamar',4.39,2.54,6.23,1.27,.32]],
  'peony-2':[7,7.5,['Utama',3.34,2.83,1.2,1.23,.3],['Anak',4.5,2.94,6.21,1.37,.31]],
  'edelweiss-1':[5,7,['Keluarga',4.18,1.43,1.63,2.05,.30],['Makan',2.12,2.89,4.11,4.38,.19],['Dapur',2.66,4.82,1.1,6.58,.19]],
  'edelweiss-2':[5,8,['Utama',2.4,2.93,4.1,1.31,.29],['Anak',2.51,4.34,4.34,5.28,.28]]
};
export function interiors(key:string) {
  return (key==='elara'?[1]:[1,2,3]).map(level=>{
    const file=level===3?key+'-open':key==='flora'?'floor'+level:key+'-'+level;
    const [w,d,...places]=plans[file] || [0,0];
    const base='/media/flora/'+file;
    return {
      level, mesh:base+'.bin',light:base+'.webp',mobile:base+'-mobile.webp',mood:base+'-mood.webp',
      rooms:cameras[file] ?? places.map(([label,x,y,u,v,pitch])=>({label,pose:[x-w/2,y-d/2,u-w/2,v-d/2,pitch]}))
    };
  });
}
