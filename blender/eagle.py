"""עיט להירו של AS digital — בנייה, אנימציה ורינדור ב-Blender (ללא ממשק).

הרצה:
  Blender -b --python blender/eagle.py -- --out <dir> --frames 1,60,120     # פריימים בודדים
  Blender -b --python blender/eagle.py -- --out <dir> --anim                # כל הרצף
  ... --save blender/eagle.blend                                            # שמירת הקובץ

הציפור תמיד במרכז הפריים; המצלמה קבועה, והציפור מסתובבת מולה כמו במעוף חולף.
את התנועה על פני המסך מוסיף האתר.
"""
import bpy, sys, math, random
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = arg("--out", "/tmp/eagle")
FRAMES = [int(f) for f in arg("--frames", "").split(",") if f]
ANIM = "--anim" in argv
SAVE = arg("--save")
RES = int(arg("--res", "800"))
SAMPLES = int(arg("--samples", "48"))
FPS = 24
SECONDS = 9.0
NFRAMES = int(FPS * SECONDS)

random.seed(4)
rad = math.radians
lerp = lambda a, b, t: a + (b - a) * t
def smooth(a, b, v):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)
def vlerp(a, b, t):
    return Vector(a).lerp(Vector(b), t)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
coll = scene.collection

# ---------------------------------------------------------------- mesh builder
class Builder:
    def __init__(self):
        self.v, self.f, self.uv, self.col, self.grp = [], [], [], [], []
    def add(self, verts, faces, uvs, cols, grp):
        o = len(self.v)
        self.v += verts
        self.f += [tuple(i + o for i in f) for f in faces]
        self.uv += uvs
        self.col += cols
        self.grp += [grp] * len(verts)
    def mirrored(self, rename):
        b = Builder()
        b.v = [(x, -y, z) for x, y, z in self.v]
        b.f = [tuple(reversed(f)) for f in self.f]
        b.uv, b.col = list(self.uv), list(self.col)
        b.grp = [rename(g) for g in self.grp]
        return b
    def build(self, name, mat):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        uvl = me.uv_layers.new(name="UVMap")
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(self.col):
            ca.data[i].color = (c[0], c[1], c[2], 1.0)
        for poly in me.polygons:
            poly.use_smooth = True
            for li in poly.loop_indices:
                uvl.data[li].uv = self.uv[me.loops[li].vertex_index]
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        me.materials.append(mat)
        groups = {}
        for i, g in enumerate(self.grp):
            if g is None:
                continue
            if g not in groups:
                groups[g] = ob.vertex_groups.new(name=g)
            groups[g].add([i], 1.0, "REPLACE")
        return ob

# ---------------------------------------------------------------- feathers
NX, NY = 16, 7

def feather(b, root, direction, length, width, grp, base, tip, roll=0.0, camber=0.012,
            bend=0.03, asym=0.0, finger=0.0, fringe=0.0, up=(0, 0, 1)):
    """נוצה אחת: רשת מעוקלת עם קנה במרכז. הצבעים נכתבים לקודקודים."""
    d = Vector(direction).normalized()
    side = Vector(up).cross(d).normalized()
    nrm = d.cross(side).normalized()
    R = Matrix.Rotation(roll, 3, d)
    side, nrm = R @ side, R @ nrm
    verts, uvs, cols = [], [], []
    jit = random.uniform(0.88, 1.12)
    for i in range(NX):
        t = i / (NX - 1)
        w = min(1.0, (t / 0.22) ** 0.6) if t > 0 else 0.0
        w *= (1 - max(0.0, (t - 0.78) / 0.22) ** 2.4) ** 0.5 if t < 1 else 0.0
        if finger:
            w *= 1 - finger * smooth(0.42, 0.6, t)
        w = max(w, 0.035)
        for j in range(NY):
            s = j / (NY - 1) * 2 - 1
            off = s * 0.5 * width * w * (1 + asym * (1 if s > 0 else -1) * 0.45)
            z = -camber * (s * s) * width / 0.08 - bend * t * t * length
            p = Vector(root) + d * (t * length) + side * off + nrm * z
            verts.append(tuple(p))
            uvs.append((t, j / (NY - 1)))
            c = vlerp(base, tip, smooth(0.15, 1.0, t)) * jit
            edge = abs(s)
            c = c * (1 + fringe * edge ** 3 + fringe * 1.6 * smooth(0.86, 1.0, t))
            if j == NY // 2:
                c = c.lerp(Vector((0.42, 0.33, 0.24)), 0.45 * (1 - t))
            cols.append(tuple(c))
    faces = []
    for i in range(NX - 1):
        for j in range(NY - 1):
            a = i * NY + j
            faces.append((a, a + NY, a + NY + 1, a + 1))
    b.add(verts, faces, uvs, cols, grp)

def loft(b, stations, n, grp_fn, col_fn):
    """גוף מסתובב מחתכים אליפטיים: (מרכז, רדיוס y, רדיוס z)."""
    verts, uvs, cols, grps = [], [], [], []
    for si, (c, ry, rz) in enumerate(stations):
        for k in range(n):
            a = 2 * math.pi * k / n
            p = Vector(c) + Vector((0, math.cos(a) * ry, math.sin(a) * rz))
            verts.append(tuple(p))
            uvs.append((si / (len(stations) - 1), k / n))
            cols.append(tuple(col_fn(p, si)))
            grps.append(grp_fn(si))
    faces = []
    for si in range(len(stations) - 1):
        for k in range(n):
            a, a2 = si * n + k, si * n + (k + 1) % n
            faces.append((a, a2, a2 + n, a + n))
    faces.append(tuple(reversed(range(n))))
    faces.append(tuple(range((len(stations) - 1) * n, len(stations) * n)))
    o = len(b.v)
    b.v += verts
    b.f += [tuple(i + o for i in f) for f in faces]
    b.uv += uvs
    b.col += cols
    b.grp += grps

# ---------------------------------------------------------------- colours
K = 0.6  # כמה כהה הנוצה
DARK = (0.030 * K, 0.019 * K, 0.013 * K)
FLIGHT = (0.075 * K, 0.048 * K, 0.034 * K)
COVERT = (0.150 * K, 0.095 * K, 0.062 * K)
COVERT_T = (0.105 * K, 0.066 * K, 0.044 * K)
LESSER = (0.215 * K, 0.140 * K, 0.090 * K)
LESSER_T = (0.150 * K, 0.095 * K, 0.062 * K)
BODY = Vector((0.110, 0.070, 0.047)) * K
WHITE = Vector((0.86, 0.83, 0.77))

# ---------------------------------------------------------------- wing layout (left = +Y)
S = Vector((0.09, 0.10, 0.070))
E = Vector((0.03, 0.36, 0.085))
Wr = Vector((0.13, 0.66, 0.075))
T = Vector((0.05, 1.03, 0.055))

def wdir(theta, droop=-0.10):
    return (-math.cos(theta), math.sin(theta), droop)

wing = Builder()
BACK = Vector((-0.02, 0, 0))

def flight_row(count, a, b_, th0, th1, len_fn, width, grp, zoff, scale, base, tip, fringe, pw=1.0, span=1.0, fingers=False, dz=0.0012):
    for i in range(count):
        u = (i + 0.5) / count
        root = a.lerp(b_, u * span) + BACK + Vector((0, 0, zoff + dz * i))
        th = lerp(th0, th1, (i / max(1, count - 1)) ** pw)
        L = len_fn(i) * scale
        if scale < 1:  # נוצות הכיסוי לא מסודרות בסרגל
            th += random.uniform(-0.05, 0.05); L *= random.uniform(0.86, 1.12)
        fing = 0.42 if (fingers and i >= 4) else 0.0
        feather(wing, root, wdir(th, -0.10 if zoff >= 0 else -0.06), L, width, grp, base, tip,
                roll=rad(-9), asym=0.5 if fingers else 0.15, finger=fing, fringe=fringe,
                bend=0.05 if scale == 1 else 0.02)

PRIM = [.40, .41, .42, .44, .46, .49, .51, .51, .48, .43]
rows = [
    # (count, from, to, th0, th1, length, width, group)
    (10, Wr, T, rad(12), rad(100), lambda i: PRIM[min(i, 9)], 0.080, "hand.L", 1.3, 0.92, True),
    (14, E, Wr, rad(-4), rad(10), lambda i: lerp(.37, .39, min(1, i / 13)), 0.082, "fore.L", 1.0, 1.0, False),
    (7, S, E, rad(-16), rad(-4), lambda i: lerp(.25, .36, min(1, i / 6)), 0.088, "hum.L", 1.0, 1.0, False),
]
for sign in (1, -1):  # צד עליון ואז צד תחתון של הכנף
    for (n, a, b_, t0, t1, lf, w, g, pw, span, fing) in rows:
        if sign == 1:
            flight_row(n, a, b_, t0, t1, lf, w, g, 0.0, 1.0, FLIGHT, DARK, 0.0, pw, span, fing)
        flight_row(n, a, b_, t0, t1, lf, w * 0.95, g, sign * 0.007, 0.52, COVERT, COVERT_T, 0.35, pw, span)
        flight_row(n + 3, a + Vector((0.012, 0, 0)), b_ + Vector((0.012, 0, 0)), t0, t1, lf, w * 0.8, g,
                   sign * 0.013, 0.31, LESSER, COVERT, 0.55, pw, span)
    # נוצות כיסוי קטנות לאורך הקצה המוביל
    chain = [(S, E, "hum.L"), (E, Wr, "fore.L"), (Wr, T, "hand.L")]
    for r, (fwd, L) in enumerate([(0.022, 0.105), (0.036, 0.085), (0.048, 0.065)]):
        for (a, b_, g) in chain:
            seg = (b_ - a)
            cnt = int(seg.length / 0.021)
            th = math.atan2(seg.y, -seg.x) - math.pi / 2 + rad(4)
            for i in range(cnt):
                root = a.lerp(b_, (i + 0.5) / cnt) + Vector((fwd, 0, sign * (0.017 + r * 0.004)))
                if g == "hand.L" and (i + 0.5) / cnt > 0.9:
                    continue
                feather(wing, root, wdir(th + random.uniform(-.08, .08), -0.05 * sign), L, 0.05, g,
                        LESSER, LESSER_T, roll=rad(-7), fringe=0.7, camber=0.006, bend=0.01)

# "זרוע" הכנף: נפח עגול לאורך העצמות, שנותן עובי לקצה המוביל
def arm_col(p, si):
    return BODY * random.uniform(1.25, 1.6)
arm_pts = [S + Vector((0.03, -0.05, 0)), S + Vector((0.03, 0, 0)), E + Vector((0.03, 0, 0)), Wr + Vector((0.03, 0, 0)),
           Wr.lerp(T, 0.55) + Vector((0.022, 0, 0)), T + Vector((0.01, -0.03, 0))]
arm_r = [0.05, 0.05, 0.04, 0.03, 0.018, 0.006]
arm_g = ["hum.L", "hum.L", "fore.L", "hand.L", "hand.L", "hand.L"]
loft_b = Builder()
st = []
for p, r in zip(arm_pts, arm_r):
    st.append((p, r, r * 0.62))
# loft מניח חתכים במישור YZ; הזרוע רצה לאורך Y, אז בונים אותה ידנית כצינור
def tube(b, pts, radii, grps, n=10):
    verts, uvs, cols, gl = [], [], [], []
    for si, (p, r) in enumerate(zip(pts, radii)):
        for k in range(n):
            a = 2 * math.pi * k / n
            verts.append(tuple(p + Vector((math.cos(a) * r, 0, math.sin(a) * r * 0.62))))
            uvs.append((si / (len(pts) - 1), k / n))
            cols.append(tuple(arm_col(p, si)))
            gl.append(grps[si])
    faces = []
    for si in range(len(pts) - 1):
        for k in range(n):
            a, a2 = si * n + k, si * n + (k + 1) % n
            faces.append((a, a + n, a2 + n, a2))
    o = len(b.v)
    b.v += verts; b.f += [tuple(i + o for i in f) for f in faces]; b.uv += uvs; b.col += cols; b.grp += gl
tube(wing, arm_pts, arm_r, arm_g)

# ---------------------------------------------------------------- body
body = Builder()
stations = [
    ((-0.43, 0, 0.000), 0.030, 0.022), ((-0.36, 0, 0.000), 0.068, 0.052), ((-0.24, 0, -0.004), 0.108, 0.096),
    ((-0.09, 0, -0.008), 0.134, 0.128), ((0.04, 0, -0.004), 0.140, 0.138), ((0.15, 0, 0.008), 0.122, 0.124),
    ((0.23, 0, 0.026), 0.088, 0.092), ((0.29, 0, 0.042), 0.072, 0.076), ((0.34, 0, 0.050), 0.068, 0.070),
    ((0.385, 0, 0.048), 0.056, 0.058), ((0.42, 0, 0.040), 0.034, 0.036), ((0.432, 0, 0.036), 0.012, 0.014),
]
def body_col(p, si):
    n = random.uniform(0.82, 1.18)
    head = smooth(0.185, 0.245, p.x + random.uniform(-0.012, 0.012))
    rump = smooth(-0.27, -0.33, p.x + random.uniform(-0.01, 0.01))
    belly = 1 - 0.25 * smooth(0.0, -0.12, p.z)
    return (BODY * n * belly).lerp(WHITE * random.uniform(0.94, 1.05), max(head, rump))
loft(body, stations, 28, lambda si: None, body_col)

# נוצות גוף: שכבות של נוצות קצרות שמכסות את הגוף ונותנות לו מרקם אמיתי
def body_feathers():
    for si in range(1, len(stations) - 2):
        (c0, ry0, rz0), (c1, ry1, rz1) = stations[si], stations[si + 1]
        seg = c1[0] - c0[0]
        steps = max(2, int(seg / 0.022))
        for q in range(steps):
            u = q / steps
            c = vlerp(c0, c1, u); ry = lerp(ry0, ry1, u); rz = lerp(rz0, rz1, u)
            n = int(2 * math.pi * (ry + rz) / 2 / 0.024)
            for k in range(n):
                a = 2 * math.pi * (k + 0.5 * (q % 2)) / n
                nrm = Vector((0, math.cos(a), math.sin(a)))
                p = c + Vector((0, nrm.y * ry, nrm.z * rz)) * 1.01
                head = smooth(0.185, 0.245, p.x + random.uniform(-0.015, 0.015))
                rump = smooth(-0.27, -0.33, p.x + random.uniform(-0.012, 0.012))
                wmix = max(head, rump)
                base = (BODY * 1.35).lerp(WHITE, wmix)
                tipc = (BODY * 0.75).lerp(WHITE * 0.9, wmix)
                L = lerp(0.075, 0.045, smooth(0.15, 0.40, p.x))
                feather(body, p, Vector((-1, nrm.y * 0.10, nrm.z * 0.10)), L * random.uniform(0.9, 1.15), 0.034, None,
                        base, tipc, fringe=0.5, camber=0.004, bend=0.0, up=nrm.cross(Vector((1, 0, 0))).cross(Vector((-1, 0, 0))) if False else nrm)
body_feathers()

# זנב
tail = Builder()
for i in range(12):
    th = rad((i - 5.5) * 5.0)
    root = Vector((-0.37, math.sin(th) * 0.03, 0.004 - abs(i - 5.5) * 0.0015))
    feather(tail, root, (-math.cos(th), math.sin(th), -0.02), 0.35, 0.078, None,
            (0.62, 0.58, 0.52), (0.88, 0.85, 0.80), roll=rad(7 if i < 6 else -7), fringe=0.05, bend=0.02)

# מקור
beak = Builder()
bst = [((0.425, 0, 0.038), 0.030, 0.030), ((0.455, 0, 0.038), 0.026, 0.028), ((0.485, 0, 0.030), 0.019, 0.022),
       ((0.505, 0, 0.014), 0.012, 0.015), ((0.512, 0, -0.004), 0.006, 0.008), ((0.510, 0, -0.016), 0.0012, 0.0015)]
loft(beak, bst, 16, lambda si: None, lambda p, si: (0.80, 0.52, 0.06))
# רגליים אסופות
feet = Builder()
for sy in (1, -1):
    fs = [((-0.36, sy * 0.045, -0.062), 0.004, 0.004), ((-0.33, sy * 0.045, -0.070), 0.017, 0.013),
          ((-0.28, sy * 0.045, -0.078), 0.020, 0.015), ((-0.23, sy * 0.045, -0.082), 0.012, 0.010), ((-0.215, sy * 0.045, -0.083), 0.002, 0.002)]
    loft(feet, fs, 10, lambda si: None, lambda p, si: (0.78, 0.50, 0.05))

# ---------------------------------------------------------------- materials
def mat_feather(name, rough=0.5, bump=0.35, scales=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    attr = nt.nodes.new("ShaderNodeAttribute"); attr.attribute_name = "Col"
    uv = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv.outputs["UV"], sep.inputs[0])
    # זקנים אלכסוניים שיוצאים מהקנה: sin(u*k + |v-.5|*m)
    sub = nt.nodes.new("ShaderNodeMath"); sub.operation = "SUBTRACT"; sub.inputs[1].default_value = 0.5
    ab = nt.nodes.new("ShaderNodeMath"); ab.operation = "ABSOLUTE"
    mu = nt.nodes.new("ShaderNodeMath"); mu.operation = "MULTIPLY_ADD"; mu.inputs[1].default_value = 520; 
    mv = nt.nodes.new("ShaderNodeMath"); mv.operation = "MULTIPLY"; mv.inputs[1].default_value = 130
    sn = nt.nodes.new("ShaderNodeMath"); sn.operation = "SINE"
    nt.links.new(sep.outputs["Y"], sub.inputs[0]); nt.links.new(sub.outputs[0], ab.inputs[0])
    nt.links.new(ab.outputs[0], mv.inputs[0])
    nt.links.new(sep.outputs["X"], mu.inputs[0]); nt.links.new(mv.outputs[0], mu.inputs[2])
    nt.links.new(mu.outputs[0], sn.inputs[0])
    bmp = nt.nodes.new("ShaderNodeBump"); bmp.inputs["Strength"].default_value = bump; bmp.inputs["Distance"].default_value = 0.002
    nt.links.new(sn.outputs[0], bmp.inputs["Height"])
    # גיוון עדין בצבע לאורך הזקנים
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -1; mr.inputs[2].default_value = 1
    mr.inputs[3].default_value = 0.86; mr.inputs[4].default_value = 1.08
    nt.links.new(sn.outputs[0], mr.inputs[0])
    mix = nt.nodes.new("ShaderNodeVectorMath"); mix.operation = "SCALE"
    nt.links.new(attr.outputs["Color"], mix.inputs[0]); nt.links.new(mr.outputs[0], mix.inputs["Scale"])
    nt.links.new(mix.outputs[0], bsdf.inputs["Base Color"])
    nt.links.new(bmp.outputs[0], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = rough
    for k, v in (("Sheen Weight", 0.35), ("Specular IOR Level", 0.35)):
        if k in bsdf.inputs: bsdf.inputs[k].default_value = v
    m.use_backface_culling = False
    return m

def mat_plain(name, color, rough=0.3):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough
    return m

M_F = mat_feather("Feather")
M_B = mat_feather("BodyFeather", rough=0.62, bump=0.25)
M_BEAK = mat_plain("Beak", (0.80, 0.50, 0.05), 0.28)
M_EYE = mat_plain("Eye", (0.004, 0.003, 0.002), 0.05)
M_IRIS = mat_plain("Iris", (0.85, 0.62, 0.10), 0.2)

# ---------------------------------------------------------------- objects
root = bpy.data.objects.new("EagleRoot", None); coll.objects.link(root)
o_body = body.build("Body", M_B)
o_tail = tail.build("Tail", M_F)
o_beak = beak.build("Beak", M_BEAK)
o_feet = feet.build("Feet", M_BEAK)
o_wl = wing.build("Wing.L", M_F)
o_wr = wing.mirrored(lambda g: g.replace(".L", ".R") if g else g).build("Wing.R", M_F)
for ob in (o_beak, o_feet):
    md = ob.modifiers.new("Subsurf", "SUBSURF"); md.levels = 2; md.render_levels = 2
parts = [o_body, o_tail, o_beak, o_feet, o_wl, o_wr]
for sy in (1, -1):
    for nm, r, x, mt in (("Iris", 0.0125, 0.392, M_IRIS), ("Pupil", 0.0085, 0.3975, M_EYE)):
        me = bpy.data.meshes.new(nm)
        import bmesh
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r); bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = True
        ob = bpy.data.objects.new(nm, me); coll.objects.link(ob); me.materials.append(mt)
        ob.location = (x, sy * (0.050 + (0.0055 if nm == "Pupil" else 0)), 0.060)
        parts.append(ob)
for ob in parts:
    ob.parent = root

# ---------------------------------------------------------------- armature
arm = bpy.data.armatures.new("Rig"); rig = bpy.data.objects.new("Rig", arm); coll.objects.link(rig)
rig.parent = root
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
JOINTS = {}
for side, sy in (("L", 1), ("R", -1)):
    m = lambda v: Vector((v.x, v.y * sy, v.z))
    for nm, a, b_ in (("hum", S, E), ("fore", E, Wr), ("hand", Wr, T)):
        eb = arm.edit_bones.new(f"{nm}.{side}"); eb.head = m(a); eb.tail = m(b_)
    JOINTS[side] = (m(S), m(E), m(Wr))
bpy.ops.object.mode_set(mode="OBJECT")
for ob in (o_wl, o_wr):
    md = ob.modifiers.new("Armature", "ARMATURE"); md.object = rig
REST = {b.name: b.matrix_local.copy() for b in arm.bones}
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"

def about(p, R):
    return Matrix.Translation(p) @ R.to_4x4() @ Matrix.Translation(-p)

def pose(frame, a, b_, c, fold):
    """a/b/c: זוויות הנפנוף של הזרוע, האמה וכף הכנף (רדיאנים); fold: קיפול כף הכנף לאחור."""
    for side, sy in (("L", 1), ("R", -1)):
        s, e, w = JOINTS[side]
        Dh = about(s, Matrix.Rotation(sy * a, 3, "X"))
        e2 = Dh @ e
        Df = about(e2, Matrix.Rotation(sy * b_, 3, "X")) @ Dh
        w2 = Df @ w
        Dk = about(w2, Matrix.Rotation(sy * fold, 3, "Z") @ Matrix.Rotation(sy * c, 3, "X")) @ Df
        for nm, D in (("hum", Dh), ("fore", Df), ("hand", Dk)):
            pb = rig.pose.bones[f"{nm}.{side}"]
            pb.matrix_basis = REST[pb.name].inverted() @ D @ REST[pb.name]
            pb.keyframe_insert("location", frame=frame)
            pb.keyframe_insert("rotation_quaternion", frame=frame)

# ---------------------------------------------------------------- choreography
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 1, NFRAMES
root.rotation_mode = "XYZ"
phase = 0.0
for f in range(1, NFRAMES + 1):
    t = (f - 1) / FPS
    u = t / SECONDS
    flap = 1 - smooth(0.30, 0.40, u) + smooth(0.66, 0.74, u)
    glide = 1 - flap
    phase += (1 / FPS) * 2 * math.pi * lerp(0.6, 1.9, flap)
    s1 = math.sin(phase)
    a = glide * rad(7 + 1.5 * math.sin(t * 2.1)) + flap * rad(4 + 40 * s1)
    b_ = glide * rad(3) + flap * rad(17 * math.sin(phase - 0.7))
    c = glide * rad(5) + flap * rad(26 * math.sin(phase - 1.3))
    fold = flap * rad(13) * max(0.0, math.cos(phase - 0.4))
    pose(f, a, b_, c, fold)
    yaw = lerp(rad(48), rad(-42), smooth(0, 1, u) * 0.5 + u * 0.5)
    roll = lerp(rad(-10), rad(-52), glide) + rad(3) * math.sin(t * 1.7) * glide
    pitch = rad(lerp(-4, 5, u))
    root.rotation_euler = (roll, pitch, yaw)
    root.location = (0, 0, -0.025 * s1 * flap)
    root.keyframe_insert("rotation_euler", frame=f)
    root.keyframe_insert("location", frame=f)

# ---------------------------------------------------------------- camera, light, render
cam = bpy.data.cameras.new("Cam"); cam.lens = 85; cam.sensor_width = 36
co = bpy.data.objects.new("Cam", cam); coll.objects.link(co)
co.location = (0, 6.9, 0.0); co.rotation_euler = (rad(90), 0, rad(180))
scene.camera = co
def sun(name, rot, strength, color, angle=3):
    l = bpy.data.lights.new(name, "SUN"); l.energy = strength; l.color = color; l.angle = rad(angle)
    o = bpy.data.objects.new(name, l); coll.objects.link(o); o.rotation_euler = [rad(r) for r in rot]
sun("Key", (48, 0, 150), 2.7, (1.0, 0.93, 0.82))
sun("Rim", (115, 0, -20), 1.7, (1.0, 0.80, 0.62), 8)
sun("Fill", (150, 0, 200), 0.55, (0.80, 0.86, 1.0), 20)
world = bpy.data.worlds.new("World"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]; bg.inputs[0].default_value = (1.0, 0.90, 0.84, 1); bg.inputs[1].default_value = 0.42

r = scene.render
for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
    try:
        r.engine = eng; break
    except TypeError:
        pass
r.resolution_x = r.resolution_y = RES
r.film_transparent = True
r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"
r.use_motion_blur = False  # פריימים חדים; טשטוש התנועה של EEVEE יצא מדורג
try:
    scene.eevee.taa_render_samples = SAMPLES
    scene.eevee.motion_blur_steps = 6
    scene.eevee.use_shadows = True
    scene.eevee.use_raytracing = True
except Exception as ex:
    print("eevee opt:", ex)
try:
    scene.view_settings.view_transform = "Standard"; scene.view_settings.look = "None"
except Exception as ex:
    print("view:", ex)

if SAVE:
    bpy.ops.wm.save_as_mainfile(filepath=SAVE)
if FRAMES:
    for f in FRAMES:
        scene.frame_set(f); r.filepath = f"{OUT}/still_{f:04d}.png"; bpy.ops.render.render(write_still=True)
if ANIM:
    r.filepath = f"{OUT}/f_"; bpy.ops.render.render(animation=True)
print("EAGLE_DONE verts:", sum(len(o.data.vertices) for o in parts if o.type == "MESH"))
