const DC = [0, 0, -1, 1, 1, 1, -1, -1];
const DR = [-1, 1, 0, 0, 1, -1, 1, -1];

/** 단일 목표 탐색용 작업 공간. 열린 칸마다 힙 항목이 하나이며 더 싼 길을 찾으면 제자리에서 올린다. */
export class OctileSearch {
  readonly parent: Int32Array;
  readonly cost: Int32Array;
  visited = 0;
  private readonly priority: Int32Array;
  private readonly heap: Int32Array;
  private readonly position: Int32Array;
  private readonly stamp: Uint32Array;
  private generation = 0;
  private length = 0;

  constructor(capacity: number) {
    this.parent = new Int32Array(capacity);
    this.cost = new Int32Array(capacity);
    this.priority = new Int32Array(capacity);
    this.heap = new Int32Array(capacity);
    this.position = new Int32Array(capacity);
    this.stamp = new Uint32Array(capacity);
  }

  private before(a: number, b: number): boolean {
    // 같은 f에서는 목표에 더 가까운 칸을 먼저 닫는다.
    return this.priority[a] < this.priority[b] ||
      (this.priority[a] === this.priority[b] && this.cost[a] > this.cost[b]);
  }

  private raise(node: number, slot: number): void {
    while (slot > 0) {
      const parent = (slot - 1) >> 1;
      const above = this.heap[parent];
      if (!this.before(node, above)) break;
      this.heap[slot] = above;
      this.position[above] = slot;
      slot = parent;
    }
    this.heap[slot] = node;
    this.position[node] = slot;
  }

  private pop(): number {
    const first = this.heap[0];
    const last = this.heap[--this.length];
    let slot = 0;
    let child = 1;
    while (child < this.length) {
      if (child + 1 < this.length && this.before(this.heap[child + 1], this.heap[child])) child++;
      if (!this.before(this.heap[child], last)) break;
      this.heap[slot] = this.heap[child];
      this.position[this.heap[slot]] = slot;
      slot = child;
      child = 2 * slot + 1;
    }
    this.heap[slot] = last;
    this.position[last] = slot;
    return first;
  }

  run(blocked: Uint8Array, width: number, start: number, goal: number): boolean {
    const depth = blocked.length / width;
    const goalX = goal % width;
    const goalZ = Math.floor(goal / width);
    this.generation = (this.generation + 1) >>> 0;
    if (!this.generation) {
      this.stamp.fill(0);
      this.generation = 1;
    }
    this.visited = 0;
    this.length = 1;
    this.heap[0] = start;
    this.stamp[start] = this.generation;
    this.cost[start] = 0;
    while (this.length) {
      const at = this.pop();
      this.visited++;
      if (at === goal) return true;
      const x = at % width;
      const z = Math.floor(at / width);
      for (let i = 0; i < DC.length; i++) {
        const nx = x + DC[i];
        const nz = z + DR[i];
        if (nx < 0 || nx >= width || nz < 0 || nz >= depth) continue;
        const next = nz * width + nx;
        if (blocked[next] && next !== goal) continue;
        const diagonal = i >= 4;
        if (diagonal && (blocked[at + DC[i]] || blocked[nz * width + x])) continue;
        const cost = this.cost[at] + (diagonal ? 14 : 10);
        const seen = this.stamp[next] === this.generation;
        if (seen && cost >= this.cost[next]) continue;
        this.stamp[next] = this.generation;
        this.parent[next] = at + 1;
        this.cost[next] = cost;
        const dx = Math.abs(nx - goalX);
        const dz = Math.abs(nz - goalZ);
        this.priority[next] = cost + 10 * Math.max(dx, dz) + 4 * Math.min(dx, dz);
        // 일관적 휴리스틱이라 이미 닫힌 칸의 비용은 더 작아질 수 없다.
        this.raise(next, seen ? this.position[next] : this.length++);
      }
    }
    return false;
  }
}
