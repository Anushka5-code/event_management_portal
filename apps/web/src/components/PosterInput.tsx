// Shrinks the chosen image so it is small enough to save.
export async function toJpeg(file: File, max = 900): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.75);
}

export default function PosterInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-2 text-sm">
      <label className="block">
        Poster (JPG or PNG)
        <input
          type="file"
          accept="image/jpeg,image/png"
          className="block mt-1"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void toJpeg(file).then(onChange);
          }}
        />
      </label>
      {value && (
        <>
          <img src={value} alt="Poster preview" className="max-h-48 rounded border" />
          <button type="button" onClick={() => onChange('')} className="text-red-600">
            Remove poster
          </button>
        </>
      )}
    </div>
  );
}