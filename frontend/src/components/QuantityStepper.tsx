import styles from "./QuantityStepper.module.css";

interface QuantityStepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  ariaLabel: string;
}

/** 個数を「− 1 ＋」のボタンで増減する(数字の入力欄は使わない)。 */
export function QuantityStepper({ value, onChange, min = 1, max, ariaLabel }: QuantityStepperProps) {
  return (
    <div className={styles.stepper} role="group" aria-label={ariaLabel}>
      <button type="button" className={styles.button} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="−">
        −
      </button>
      <span className={styles.value}>{value}</span>
      <button
        type="button"
        className={styles.button}
        disabled={max !== undefined && value >= max}
        onClick={() => onChange(value + 1)}
        aria-label="＋"
      >
        ＋
      </button>
    </div>
  );
}
