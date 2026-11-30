import { recipeTarget, recipeTargetBasis, type Product } from "../lib/catalogue";

export function NutritionSummary({ product }: { product: Product }) {
  const { protein, kcal, portionProtein } = product.nutrition;
  return (
    <div className="nutrition-summary">
      <p className="nutrition-basis">{recipeTargetBasis}</p>
      <dl className="nutrition-figures">
        <div>
          <dt>Protein</dt>
          <dd>{protein} g</dd>
        </div>
        <div>
          <dt>Energy</dt>
          <dd>{kcal} kcal</dd>
        </div>
      </dl>
      <p>Estimated <strong>{portionProtein} g protein</strong> per {recipeTarget.portionGrams} g.</p>
    </div>
  );
}
