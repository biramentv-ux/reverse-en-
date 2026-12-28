// Hides or shows the preparation panels under each deck. Nothing is removed.
export const DECK_VIEW_KEY='vector-deck-view-v1';
export function mountDeckView({document,storage}){
  const host=document.querySelector('.top-actions');
  if(!host)return null;
  const button=document.createElement('button');
  button.type='button';button.id='deck-view';button.className='quiet';
  const apply=essential=>{
    document.body.dataset.deckView=essential?'essential':'full';
    button.textContent=essential?'DECK PANELS: OFF':'DECK PANELS: ON';
    button.setAttribute('aria-pressed',String(essential));
  };
  let saved='full';
  try{saved=storage?.getItem(DECK_VIEW_KEY)||'full';}catch{}
  apply(saved==='essential');
  button.onclick=()=>{
    const essential=document.body.dataset.deckView!=='essential';apply(essential);
    try{storage?.setItem(DECK_VIEW_KEY,essential?'essential':'full');}catch{}
  };
  host.prepend(button);
  return button;
}
