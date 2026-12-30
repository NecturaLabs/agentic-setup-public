# Choosing the techniques

The list names what modern games are made with. Use it twice: to be sure no area was forgotten, and as shared words for briefs,
prompts and reviews ("contact shadows under the feet", not "better shadows").

## Contents

- How to choose
- What usually decides
- The list: light, shadow, reflection, ray tracing, materials, geometry, air, water, foliage, camera, anti-aliasing, animation,
  AI behavior, effects, game feel, audio, world, performance

## How to choose

Using an engine to its fullest means that every area was considered and the engine's best fitting answer is really switched on. It does
not mean switching everything on. Each technique costs frame time, memory, work or readability.

1. **Set the budget first.** Frame time on the weakest device from the brief (16.7 ms at 60 frames a second, 8.3 at 120), split into
   game thread, render thread and GPU, plus memory and download size.
2. **Go through every area below.** Give it a verdict from the brief, `DESIGN.md` and your research on this engine version: what the
   engine offers under which name, whether it is production-ready, and which platforms it runs on.
3. **Write `docs/tech.md`** with three tables. *In use*: area, technique, the engine's feature and setting, where it is configured.
   *Later*: what it would add and the milestone that decides it. *Not here*: the reason. A whole area can be one line ("Water: there is
   none").
4. **Show the user the choices that change how the game looks, feels or runs**, with what each costs and your recommendation. The
   rest is stated, not asked.
5. **Prove the expensive ones** in the smallest scene on this machine and, where it differs, on the weakest target.
6. **Measure** the same camera or route before and after, and write both numbers. Remove what does not earn its cost.

An engine's defaults are choices too. Read which of these it turns on by itself, and turn off what the look or the budget refuses.

## What usually decides

| The game is | Then usually |
|---|---|
| Competitive or fast | Low delay and clear figures win: no motion blur, depth of field, film grain or color fringes in play; no generated frames by default |
| Web, phone or old hardware | Baked light, few materials, atlases, instancing, simple shadows, small downloads. Check what the platform's graphics API can do at all |
| Stylized | Shape, color and light carry it. Consistency beats resolution: few materials, one texture density, controlled exposure |
| Photorealistic | Every area is under scrutiny, and one weak one breaks the rest. Material and light quality first, then detail |
| 2D | Light, materials, particles, camera, animation, feel and audio still apply. Most of geometry, reflections and ray tracing does not |
| Open world | Streaming, level of detail, instancing and memory are architecture, decided at the start |
| Small or indoors | Skip the world-scale machinery |
| Networked | Whatever changes the outcome runs on fixed rules on the server. Effects and animation only show it |

**Game feel** and **audio** are the two areas most often left for the end and most often missed by players. Give both a verdict now and a
place in the first playable version.

## The list

**Lighting.** *Settle: does light move, does the time of day change, what are the light sources in the scene?*
Global Illumination (GI), Real-time GI, Baked GI, Lightmaps, Light Probes, Irradiance Volumes, DDGI (Dynamic Diffuse Global
Illumination), Radiance Cache, Surfel GI, Voxel GI (VXGI), Screen-Space GI (SSGI), Lumen-style Hybrid GI, Multi-Bounce Indirect Light,
Color Bleeding, Sky Light, Skylight Occlusion, Bent Normals, Spherical Harmonics (SH) Lighting, Image-Based Lighting (IBL), HDRI
Environment Lighting, Physical Sun & Sky, Directional Light, Point / Spot / Rect / Area Lights, LTC Area Lights, IES Light Profiles,
Light Functions / Gobos / Cookies, Emissive Lighting, Practical Lights, Motivated Lighting, Three-Point Lighting, Rim Light, Bounce
Card / Fill Light, Light Portals, Clustered Forward / Deferred Lighting, Tiled Lighting, Many-Light Sampling, ReSTIR, MegaLights-style
Stochastic Lighting, Light Leaking Prevention, Physically Based Light Units (Lux, Lumens, Candela), Kelvin Color Temperature,
Time-of-Day Lighting.

**Shadows and occlusion.** *Settle: which lights cast shadows, how far away, how soft, and what grounds things on the floor?*
Shadow Maps, Cascaded Shadow Maps (CSM), Cascade Blending, Virtual Shadow Maps, PCF Soft Shadows, PCSS (Percentage-Closer Soft
Shadows), Contact Shadows, Screen-Space Shadows, Distance Field Shadows, Capsule Shadows, Ray-Traced Shadows, Cloud Shadows, Shadow
Bias / Slope Bias, Ambient Occlusion (AO), SSAO, HBAO+, GTAO, Ray-Traced AO (RTAO), Distance Field AO, Baked AO, Specular Occlusion,
Micro-Shadowing, Horizon-Based Occlusion.

**Reflections.** *Settle: are there mirrors, wet floors, metal or glass that a player looks at?*
Screen-Space Reflections (SSR), Hi-Z SSR, Reflection Probes, Reflection Captures, Box-Projected / Parallax-Corrected Cubemaps, Planar
Reflections, Ray-Traced Reflections, Hybrid Reflections (SSR + RT Fallback), Stochastic SSR, Glossy Reflections, Fresnel, Specular
Highlights, Specular Anti-Aliasing.

**Ray tracing and path tracing.** *Settle: does the weakest device have the hardware, and what falls back where it does not?*
Hardware Ray Tracing, Ray Queries / Inline Ray Tracing, BVH (Bounding Volume Hierarchy), TLAS / BLAS, RT Global Illumination (RTGI), RT
Reflections, RT Shadows, RT Translucency, RT Caustics, Path Tracing, Denoising, SVGF / Temporal Denoiser, NRD-style Denoising,
Importance Sampling, Blue Noise Sampling.

**Materials and surfaces.** *Settle: real or painted surfaces, how much wear, how close does the camera come?*
PBR (Physically Based Rendering), Metallic / Roughness Workflow, Albedo / Base Color, Normal Maps, Detail Normal Maps, Roughness Maps,
Height Maps, Parallax Occlusion Mapping (POM), Displacement, Tessellation, Micro-Displacement, Triplanar Mapping, Layered Materials,
Material Blending, Vertex Color Blending, Height-Based Blending, Clear Coat, Anisotropy, Sheen, Thin-Film Iridescence, Subsurface
Scattering (SSS), Screen-Space Subsurface Scattering, Translucency, Two-Sided Foliage Shading, Transmission, Multi-Scatter Energy
Compensation, GGX / Microfacet BRDF, Detail Textures, Texture Atlases, Trim Sheets, Tileable Textures, Texture Bombing / Anti-Tiling,
Stochastic Texturing, Decals, Deferred Decals, Mesh Decals, Wear & Tear / Edge Wear, Weathering, Grime / Dirt Masks, Curvature Maps,
Wetness / Rain Puddles, Snow Accumulation, Moss / Age Layers, Procedural Materials.

**Geometry and detail.** *Settle: how much is on screen at once, how far does one see, who makes the levels of detail?*
Level of Detail (LOD), HLOD (Hierarchical LOD), Virtual Geometry (Nanite-style), Meshlets / Cluster Culling, GPU-Driven Rendering,
Indirect Draw, Instancing, Hierarchical Instanced Meshes, Impostors, Octahedral Impostors, Billboards, Mesh Simplification, Bevel /
Chamfer Edges, Weighted Normals, Smoothing Groups, Silhouette Detail, Kitbashing, Modular Assets, Frustum Culling, Occlusion Culling,
Hi-Z Occlusion, Distance Culling, Streaming, Virtual Texturing, Runtime Virtual Texturing, Mipmapping, Texture Streaming.

**Atmosphere and sky.** *Settle: is there an outside, does weather change play, what does the air look like indoors?*
Physical Sky Atmosphere, Rayleigh Scattering, Mie Scattering, Aerial Perspective, Height Fog, Exponential Height Fog, Volumetric Fog,
Froxel Fog, God Rays / Light Shafts, Crepuscular Rays, Volumetric Clouds, Cloud Shadows, Sky Dome, Star Field / Night Sky, Moonlight,
Weather System, Rain / Snow Particles, Wind System, Dust / Haze, Heat Shimmer.

**Water.** *Settle: is it looked at, waded through, swum in or sailed on?*
FFT Ocean, Gerstner Waves, Water Caustics, Underwater Fog, Refraction, Foam, Shoreline Waves, Flow Maps, Depth-Based Water Color, Water
Reflections, Wet Surfaces, Ripples.

**Foliage and nature.** *Settle: how dense, how near, and does it react to the player?*
Foliage Wind Animation, Vertex Wind, Pivot Painter, Grass Instancing, Grass Interaction, Tree Impostors, Foliage Translucency, Leaf
Backlighting, Alpha-to-Coverage, Dithered LOD Transition, Procedural Scattering, Biome Rules, Ground Cover, Rocks & Debris Scattering,
Terrain Blending, Landscape Layers.

**Post-processing and camera.** *Settle: how much of the look is the lens, and what may never hide play?*
HDR Rendering, Tone Mapping, ACES, Filmic Tone Curve, AgX, Color Grading, LUTs, Auto-Exposure / Eye Adaptation, EV100 Exposure, Local
Exposure, Bloom, Lens Flare, Anamorphic Flare, Depth of Field (DoF), Bokeh, Motion Blur, Per-Object Motion Blur, Chromatic Aberration,
Vignette, Film Grain, Lens Distortion, Sharpening, Physical Camera (Aperture, Shutter, ISO), Cine Camera, Focal Length / Sensor Size,
Camera Shake, White Balance.

**Anti-aliasing and upscaling.** *Settle: sharp or smooth, does the user accept pictures that are not drawn in full?*
TAA (Temporal Anti-Aliasing), TSR (Temporal Super Resolution), DLSS, FSR, XeSS, MSAA, FXAA, SMAA, Temporal Reprojection, Jitter, Motion
Vectors, Dynamic Resolution, Frame Generation.

**Animation and characters.** *Settle: where do the moves come from, how many characters at once, how close are faces?* Skeletal Animation,
Root Motion or Movement by Code, Inertialization, Dead Blending, Distance Matching, Stride and Orientation Warping, Sync Markers, Foot
Locking, Control Rig, IK (Inverse Kinematics), Full-Body IK, Foot IK / Foot Placement, Motion Matching, Animation Blending, Blend Spaces,
State Machines, Motion Warping, Procedural Animation, Additive Animation, Ragdoll, Physical Animation, Cloth Simulation, Hair / Groom,
Strand Hair, Facial Animation, Blend Shapes / Morph Targets, Eye Shading, Skin Shading, Secondary Motion, Retargeting, Animation Budget,
Animation Compression, Baked Crowd Animation, Paired Animation, Generated Motion.

**AI behavior.** *Settle: who decides for itself, how many at once, and what should the player notice about them?*
State Machine, Hierarchical State Machine, Behavior Tree, State Tree, Utility AI, GOAP, HTN Planning, Blackboard, Sight Cones, Hearing,
Last Known Position, Alert Levels, Navigation Mesh, Navigation Links, Flow Field, Local Avoidance (RVO / ORCA), Steering, Spatial Queries,
Cover System, Smart Objects, Attack Tokens, Squad Roles, Barks, AI Director, Dynamic Difficulty, Companion AI, Crowd Simulation, AI Level of
Detail, Time Slicing, Learned Agents, Language-Model Characters.

**Effects and physics.** *Settle: which effects carry information, and what may a player break, push or drive?*
Particle Systems, GPU Particles, Niagara-style VFX, Flipbook Textures, Soft Particles, Fluid Simulation, Smoke / Fire Simulation,
Destruction, Fracture, Rigid Body Physics, Vehicle Physics, Soft Body, Debris, Impact Effects, Screen-Space Effects.

**Game feel.** *Settle: which three actions happen most often, and how should each feel in the hand?*
Hit Stop, Screen Shake, Camera Lag / Smoothing, Camera Look-Ahead, Coyote Time, Input Buffering, Animation Canceling, Juice, Haptics /
Rumble, Responsive Controls, Easing Curves, Squash & Stretch, Anticipation, Follow-Through.

**Audio.** *Settle: what must a player hear to play well, what sets the mood, and is there speech?*
Spatial Audio, HRTF, Occlusion / Obstruction, Reverb Zones, Convolution Reverb, Ambisonics, Procedural Audio, Adaptive Music, Dynamic
Mixing, Footstep Surface Detection, Doppler Effect, Ambient Soundscapes.

**World building.** *Settle: built by hand, by rules or both, and how does a player know where to go?*
World Partition / Streaming, Open World Streaming, Procedural Content Generation (PCG), Data Layers, Level Instances, Landscape
Sculpting, Spline Tools, Road Generation, Set Dressing, Environmental Storytelling, Composition, Leading Lines, Value Hierarchy, Color
Scripting, Silhouette Readability, Scale Reference, Clutter / Props.

**Performance.** *Settle: what is measured, where, with which tool, and what happens when the budget breaks?*
Frame Budget, GPU Profiling, Draw Call Batching, Async Compute, Shader Caching, PSO Precaching, Variable Rate Shading, Overdraw
Reduction, Memory Streaming, Bindless Rendering, Render Graph.
