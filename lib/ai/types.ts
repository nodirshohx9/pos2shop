export interface ParsedProduct {
  name: string;
  description: string | null;
  price: number | null;
  oldPrice: number | null;
  currency: string | null;
  sizes: string[];
  colors: string[];
  category: string | null;
  deliveryAvailable: boolean;
  deliveryInfo: string | null;
  sellerContact: string | null;
}

export interface ParseResult {
  data: ParsedProduct;
  provider: string;
  confidence: "low" | "medium" | "high";
  warnings: string[];
}

export interface AiProvider {
  readonly name: string;
  parseProduct(caption: string): Promise<ParseResult>;
}

export const EMPTY_PARSED_PRODUCT: ParsedProduct = {
  name: "",
  description: null,
  price: null,
  oldPrice: null,
  currency: null,
  sizes: [],
  colors: [],
  category: null,
  deliveryAvailable: false,
  deliveryInfo: null,
  sellerContact: null,
};
