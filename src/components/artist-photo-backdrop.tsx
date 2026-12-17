import Image from "next/image";

/**
 * The photo layer of a wide artist banner. Artist photos are small squares
 * (Spotify's largest is 640px), so stretching one across the banner looks
 * pixelated. Instead the photo sits sharp at banner height on the right, fading
 * into a blurred copy of itself that fills the rest. Put text and gradients
 * after it inside a `relative overflow-hidden` box.
 */
export function ArtistPhotoBackdrop({ src, alt, priority }: { src: string; alt: string; priority?: boolean }) {
  return (
    <>
      <Image src={src} alt="" aria-hidden fill sizes="96px" className="scale-150 object-cover blur-2xl brightness-90" />
      <div className="absolute inset-y-0 right-0 aspect-square h-full max-w-full">
        <Image
          src={src}
          alt={alt}
          fill
          sizes="288px"
          priority={priority}
          className="object-cover object-[center_25%] [mask-image:linear-gradient(to_right,transparent,black_40%)]"
        />
      </div>
    </>
  );
}
