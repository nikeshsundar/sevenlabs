import type { Voice } from './bridge'

/** The voices of the house model, women first, in the order the model has them. */
export const HOUSE: Voice[] = ['Thalia', 'Clio', 'Erato', 'Urania', 'Melpo', 'Orpheus', 'Linus', 'Arion', 'Musaeus', 'Homer'].map(
  (name, sid) => ({ id: `house-${sid}`, name, kind: 'house', sid })
)
