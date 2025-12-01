export default function Card({ title, children }: { title: string; children: any }) {
  return (
    <div className="border rounded-xl p-4 shadow-sm bg-white">
      <div className="font-semibold mb-2">{title}</div>
      {children}
    </div>
  );
}
