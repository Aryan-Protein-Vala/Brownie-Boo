import {
  recipeTargetBasis,
  recipeTargetDescription,
  recipeTargetEnergy,
  recipeTargetProtein,
} from "../../lib/catalogue";
import { ProteinTargetNumber } from "../../components/nutrition";
import styles from "./protein-target.module.css";

export const targetAlt = recipeTargetDescription;
export const targetCaption = recipeTargetDescription;

export function ProteinTarget({ poster = false }: { poster?: boolean }) {
  return (
    <div className={poster ? styles.poster : styles.hero}>
      <strong>
        <span>{poster ? <span>{recipeTargetProtein}</span> : <ProteinTargetNumber />} protein</span>
        <span>{recipeTargetEnergy.toLowerCase()}</span>
      </strong>
      <small>{recipeTargetBasis}</small>
    </div>
  );
}
