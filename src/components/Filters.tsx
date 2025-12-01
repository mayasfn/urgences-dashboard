type Props<T> = {
  label: string;
  options: T[];
  values: T[];
  setValues: (v: T[]) => void;
  render?: (v: T) => string;
};

function MultiSelect<T>({ label, options, values, setValues, render }: Props<T>) {
  const display = (v: T) => (render ? render(v) : (v as any)?.toString?.() ?? "");
  return (
    <div>
      <label className="block text-sm font-medium mb-1">{label}</label>
      <select
        multiple
        className="w-full border rounded p-2 h-32"
        value={values.map((v) => display(v))}
        onChange={(e) => {
          const selected: string[] = Array.from(e.target.selectedOptions).map((o) => o.value);
          const mapped = options.filter((o) => selected.includes(display(o)));
          setValues(mapped);
        }}
      >
        {options.map((o, i) => (
          <option key={i} value={display(o)}>
            {display(o)}
          </option>
        ))}
      </select>
    </div>
  );
}

export default MultiSelect;
