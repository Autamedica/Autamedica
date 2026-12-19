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

  export type FigmaEnumValue =
    | string
    | number
    | boolean
    | ReactElement
    | undefined;

  export interface FigmaAPI {
    connect<TMappedProps extends Record<string, unknown> = Record<string, never>>(
      component: ElementType,
      figmaNodeUrl: string,
      options: FigmaConnectOptions<TMappedProps>,
    ): void;
    string(layerName: string): string;
    boolean(layerName: string): boolean;
    boolean<
      TTrue extends FigmaEnumValue,
      TFalse extends FigmaEnumValue = undefined,
    >(
      layerName: string,
      valueMapping: Readonly<{ true?: TTrue; false?: TFalse }>,
    ): TTrue | TFalse;
    enum<TValue extends FigmaEnumValue>(
      layerName: string,
      valueMapping: Readonly<Record<string, TValue>>,
    ): TValue;
    instance<TInstance = ReactNode>(layerName: string): TInstance;
    children(layerNames: string | ReadonlyArray<string>): ReactNode;
    textContent(layerName: string): string;
    nestedProps<TProps extends Record<string, unknown>>(
      layerName: string,
      props: TProps,
    ): TProps;
  }

  const figma: FigmaAPI;
  export default figma;
}
