type ProgressBarProps = {
  value: number;
  max: number;
  classPrefix: string;
  ariaLabel?: string;
};

export const ProgressBar = ({ value, max, classPrefix, ariaLabel }: ProgressBarProps) => {
  const announcement =
    ariaLabel === undefined
      ? { 'aria-hidden': true as const }
      : {
          role: 'progressbar',
          'aria-label': ariaLabel,
          'aria-valuemin': 0,
          'aria-valuemax': max,
          'aria-valuenow': value,
        };
  return (
    <div className={`${classPrefix}-track`} {...announcement}>
      <div
        className={`${classPrefix}-fill`}
        style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
      />
    </div>
  );
};
