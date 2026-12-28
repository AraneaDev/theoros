declare module 'simpleheat' {
    interface SimpleHeat {
        data(data: Array<[number, number, number]>): this;
        max(max: number): this;
        add(point: [number, number, number]): this;
        clear(): this;
        radius(r: number, blur?: number): this;
        resize(): this;
        gradient(grad: Record<number, string>): this;
        draw(minOpacity?: number): this;
    }

    function simpleheat(canvas: HTMLCanvasElement | string): SimpleHeat;
    export default simpleheat;
}
