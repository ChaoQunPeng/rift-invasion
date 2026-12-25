"""生成原创的分节异虫背甲，坐标以原模型中心为原点，正 Z 朝向玩家。"""
import json
import math
from pathlib import Path
import struct

vertices = []


def plate(cx, cy, cz, width, height, depth, tilt=0):
    """沿纵轴构造多面甲片，左右侧刺用倾角向尾部收拢。"""
    def point(i, j):
        """将横截面上的点旋转到甲片局部方向。"""
        a = i * math.pi / 6
        radius, z = [(0, -1), (.76, -.5), (1, .24), (.65, .78), (0, 1)][j]
        x = width * math.cos(a) * radius
        y = height * math.sin(a) * radius
        return (cx + x * math.cos(tilt) + z * depth * math.sin(tilt), cy + y,
                cz - x * math.sin(tilt) + z * depth * math.cos(tilt))

    for i in range(12):
        for j in range(4):
            if j:
                vertices.extend([point(i,j), point(i+1,j), point(i,j+1)])
            if j < 3:
                vertices.extend([point(i+1,j), point(i+1,j+1), point(i,j+1)])


# 重叠的腹节、肩甲与向后弯折的对称尖刺共用一次绘制。
for index, size in enumerate([.52, .72, .91, 1, .9, .67]):
    z = -.56 + index * .2
    plate(0, 0, z, .36 * size, .28 * size, .2)
    for side in (-1, 1):
        plate(side * size * .32, -.025, z - .08, .08, .12 * size, .25, -side * .69)
        plate(side * size * .16, .16 * size, z, .13 * size, .105, .17, -side * .32)

# 单个无索引三角网格，运行时复用游戏内的受击材质。
data = b''.join(struct.pack('<3f', *v) for v in vertices)
doc = {
    'asset': {'version': '2.0', 'generator': 'Rift Invasion / create_bug.py'},
    'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
    'meshes': [{'primitives': [{'attributes': {'POSITION': 0}}]}],
    'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': len(vertices),
                   'type': 'VEC3', 'min': list(map(min, zip(*vertices))),
                   'max': list(map(max, zip(*vertices)))}],
    'bufferViews': [{'buffer': 0, 'byteLength': len(data)}],
    'buffers': [{'byteLength': len(data)}],
}
header = json.dumps(doc).encode()
header += b' ' * (-len(header) % 4)
target = Path(__file__).resolve().parents[1] / 'src/engine/bug.glb'
target.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(header) + len(data),
                               len(header), b'JSON') + header +
                   struct.pack('<I4s', len(data), b'BIN\0') + data)
