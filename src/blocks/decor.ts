import { BlockId, type BlockSoundGroup, type ToolType } from './types';

export const woods = ['oak', 'birch', 'spruce'] as const;
const woodNames = ['дуб', 'берёза', 'ель'];
export const colors = ['white','orange','magenta','light_blue','yellow','lime','pink','gray',
  'light_gray','cyan','purple','blue','brown','green','red','black'] as const;
const shades = ['белый','оранжевый','пурпурный','голубой','жёлтый','лаймовый','розовый','серый',
  'светло-серый','бирюзовый','фиолетовый','синий','коричневый','зелёный','красный','чёрный'];

export interface Decor {
  id: BlockId;
  key: string;
  name: string;
  kind: string;
  texture: string;
  tool: ToolType;
  sound: BlockSoundGroup;
  floor?: boolean;
  seat?: boolean;
  interactive?: boolean;
}

export const decor: Decor[] = [];
function add(id: number, key: string, name: string, texture: string, options: Partial<Decor> = {}) {
  decor.push({ id, key, name, texture, kind:key, tool:'axe', sound:'wood', ...options });
}

// Fixed ranges. Only append variants, never reorder the material/color palettes.
woods.forEach((wood,i) => {
  const title = (noun:string) => noun + ' · ' + woodNames[i];
  const texture = wood + '_planks';
  add(400+i, wood+'_chair', title('Стул'), texture, {kind:'chair', seat:true, floor:true});
  add(403+i, wood+'_bench', title('Скамейка'), texture, {kind:'bench', seat:true, floor:true});
  add(406+i, wood+'_table', title('Обеденный стол'), texture, {kind:'table', floor:true});
});
add(409,'throne','Королевский трон','spruce_planks',{seat:true, floor:true});
colors.forEach((color,i) => {
  add(410+i,color+'_sofa','Диван · '+shades[i],color+'_wool',
    {kind:'sofa',sound:'wool',seat:true,floor:true});
});

const byId = new Map(decor.map(entry => [entry.id, entry]));
export function decorOf(id:number) { return id < 400 ? undefined : byId.get(id); }
export function interactiveDecor(id:number) {
  const entry = decorOf(id);
  return Boolean(entry?.seat || entry?.interactive);
}
