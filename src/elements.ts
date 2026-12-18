export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing workspace control: ${id}`);
  return node as T;
}

export function button(id: string) {
  return element<HTMLButtonElement>(id);
}

export function visible(node: HTMLElement, show: boolean) {
  node.hidden = !show;
}

export const phoneLayout = matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px)');
