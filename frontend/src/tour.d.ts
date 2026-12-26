declare module 'virtual:tki-grids' {
  const grids: typeof import('./data/walkable.json');
  export default grids;
}

declare module 'virtual:tki-rooms' {
  const cameras: Partial<Record<string, {label:string; pose:number[]}[]>>;
  export default cameras;
}
