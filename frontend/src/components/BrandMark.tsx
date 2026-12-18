interface BrandMarkProps {
  large?: boolean;
}

/** Wordmark: a strip of masking tape and the product name. */
export function BrandMark({ large = false }: BrandMarkProps) {
  return (
    <span className={large ? "brand large" : "brand"}>
      <span className="brand-tape" aria-hidden="true" />
      Demos Vault
    </span>
  );
}
