import { recipeTarget, recipeTargetBasis, recipeTargetProtein, type Product } from "../lib/catalogue";

export function ProteinTargetNumber() {
  return (
    <span className="protein-target-number">
      {recipeTargetProtein}
      <svg viewBox="0 0 126 12" preserveAspectRatio="none" aria-hidden="true">
        <path d="M2 8.6C36 2 83 1.8 123 3.8M34 9.7c22-2.3 49-3.5 73-3" />
      </svg>
    </span>
  );
}

export function NutritionSummary({
  product,
  compact = false,
}: {
  product: Product;
  compact?: boolean;
}) {
  const { protein, kcal, portionProtein } = product.nutrition;
  return (
    <div className={compact ? "nutrition-summary nutrition-summary--compact" : "nutrition-summary"}>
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
      {!compact && <p>Estimated <strong>{portionProtein} g protein</strong> per {recipeTarget.portionGrams} g.</p>}
    </div>
  );
}
