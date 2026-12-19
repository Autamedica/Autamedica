declare module '@figma/code-connect' {
  import type { ElementType, ReactElement, ReactNode } from 'react';

  export interface FigmaConnectLink {
    name: string;
    url: string;
  }

  export interface FigmaConnectOptions<TProps extends Record<string, unknown>> {
    props?: TProps;
    variant?: Record<string, string | boolean>;
    example: (props: TProps) => ReactElement;
    imports?: string[];
    links?: ReadonlyArray<FigmaConnectLink>;
  }

  export interface FigmaAPI {
    connect<TMappedProps extends Record<string, unknown> = Record<string, never>>(
      component: ElementType,
      figmaNodeUrl: string,
      options: FigmaConnectOptions<TMappedProps>,
    ): void;
    string(layerName: string): string;
    boolean(layerName: string): boolean;
    boolean<TTrue, TFalse = undefined>(
      layerName: string,
      valueMapping: { true?: TTrue; false?: TFalse },
    ): TTrue | TFalse;
    enum<TValue>(
      layerName: string,
      valueMapping: Record<string, TValue>,
    ): TValue;
    instance<TInstance = ReactNode>(layerName: string): TInstance;
    children(layerNames: string | string[]): ReactNode;
    textContent(layerName: string): string;
    nestedProps<TProps extends Record<string, unknown>>(
      layerName: string,
      props: TProps,
    ): TProps;
  }

  const figma: FigmaAPI;
  export default figma;
}
