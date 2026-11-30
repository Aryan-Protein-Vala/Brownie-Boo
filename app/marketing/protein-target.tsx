import {
  recipeTargetBasis,
  recipeTargetDescription,
  recipeTargetEnergy,
  recipeTargetProtein,
} from "../../lib/catalogue";
import styles from "./protein-target.module.css";

export const targetAlt = recipeTargetDescription;
export const targetCaption = recipeTargetDescription;

export function ProteinTarget({ poster = false }: { poster?: boolean }) {
  return (
    <div className={poster ? styles.poster : styles.hero}>
      <strong>
        <span><span className={styles.ring}>{recipeTargetProtein}</span> protein</span>
        <span>{recipeTargetEnergy.toLowerCase()}</span>
      </strong>
      <small>{recipeTargetBasis}</small>
    </div>
  );
}
