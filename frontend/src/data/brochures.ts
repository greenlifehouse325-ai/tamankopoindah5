export type Brochure = {
  title: string;
  file: string;
  pages: number;
  size: string;
};

const pdf = (id:string, title:string, pages:number, size:string): Brochure =>
  ({ title, file:'/media/brosur/'+id+'.pdf', pages, size });

export const gardenville = pdf('gardenville','Gardenville',13,'6,8 MB');
export const verona = pdf('verona','Verona',2,'11,3 MB');
export const pinewood = pdf('pinewood','S.O.H.O. Pinewood',9,'7,8 MB');
export const map = pdf('peta-kawasan','Peta kawasan',1,'16,1 MB');
export const printEditions = [
  pdf('gardenville-ringkas','Gardenville satu lembar',2,'1,3 MB'),
  pdf('gardenville-lipat','Gardenville lipat',2,'3,9 MB'),
];

export const publications = [
  {id:'gardenville', cluster:'gardenville', brochure:gardenville, subtitle:'Elara, Edelweiss A dan B, Peony C, Calista, serta Flora.'},
  {id:'verona', cluster:'grand-sommerville', brochure:verona, subtitle:'Denah dan spesifikasi Verona di Grand Sommerville.'},
  {id:'pinewood', cluster:'pinewood-soho', brochure:pinewood, subtitle:'Denah tipe Standard dan Hook serta peta kavling.'},
];

// Referensi halaman di e-brosur. Verona berbeda dari tipe Alpine di katalog.
const pages:Record<string,number> = {elara:9, edelweiss:4, calista:7, flora:8, 'peony-c':6};
export function unitSheet(cluster:string, unit:string) {
  if (cluster==='gardenville' && pages[unit]) return gardenville.file+'#page='+pages[unit];
  if (cluster==='pinewood-soho' && unit==='office-showroom-house') return pinewood.file+'#page=4';
}
