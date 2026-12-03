// Recipe definitions. Requirements are counted from the burger composition (order-free).

export type RecipeToken = 'cookedPatty' | 'cheese' | 'lettuce' | 'tomato' | 'bacon' | 'pickle';

export interface RecipeDef {
  id: string;
  name: string;
  bonus: number;
  needs: Partial<Record<RecipeToken, number>>;
  color: string;
}

export const RECIPES: RecipeDef[] = [
  {
    id: 'double',
    name: 'Double Cheeseburger',
    bonus: 18,
    needs: { cookedPatty: 2, cheese: 2 },
    color: '#ffb300',
  },
  {
    id: 'bacon',
    name: 'Bacon Burger',
    bonus: 16,
    needs: { cookedPatty: 1, cheese: 1, bacon: 1 },
    color: '#e0533a',
  },
  {
    id: 'classic',
    name: 'Classic Burger',
    bonus: 12,
    needs: { cookedPatty: 1, cheese: 1, lettuce: 1, tomato: 1 },
    color: '#4caf50',
  },
];
