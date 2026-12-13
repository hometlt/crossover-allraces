import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const limit = 1024
const key = name => name.replaceAll('\\','/').replace(/^\/+/, '').replace(/^Base\.SC2Assets\//i,'').toLowerCase()
const modelPath = /(?:^|\/)units\/.*\.m3$/i
const excluded = /(?:^|[\/_.-])(?:portrait[s]?|wireframe|icon[s]?|btn|ui)(?:[\/_.-]|$)/i
const required = new Set([
  'boar_diffuse.dds',
  'aquilaparts_emis.dds',
  'fixer_body_emissive.dds',
  'fabricator_normal.dds',
  'vulture_umojan_emissive.dds',
  'vulture_umojan_diffuse.dds',
  'vulture_umojan_diff.dds',
  'slayn_missile_turret_diff_ds_tc.dds',
  'sentrytank_emissive2.dds',
  'sentrytank_diffuse.dds',
  'nighthawkfighterdronehead_specular.dds',
  'nighthawkfighterdronehead_diffuse.dds',
  'colossus_nerazim_collection_spec.dds',
  'colossus_nerazim_collection_diff.dds',
  'vulture_remastered_ds_portrait_spec.dds',
  'seekerdrone_portrait_emissive.dds',
  'seekerdrone_portrait_diffuse.dds',
  'reaver_forged_portrait_emissive.dds',
  'reaver_forged_portrait_diffuse.dds',
  'genetronconstruction_emissive.dds',
])
const budget = {maxDepth:128,maxNodes:100000,maxScalarBytes:8*1024**2}

export async function limitUnitTextures(files,repo,{explicitOnly=false,models:modelPattern=modelPath} = {}) {
  const use = file => import(pathToFileURL(path.resolve(repo,file)).href)
  const [reader,material,dds,compressed,writer,raster] = await Promise.all([
    use('models/src/m3/runtime/read-sections.js'),
    use('models/dist/m3/material-parameters.js'),
    use('../modkit-core/extensions/images/dist/dds/codec.js'),
    use('../modkit-core/extensions/images/dist/dds/compressed.js'),
    use('../modkit-core/extensions/images/dist/dds/encode.js'),
    use('../modkit-core/extensions/images/dist/ops/raster-transforms.js'),
  ])
  const textures = new Map(), names = new Map(), selected = new Set()
  const models = files.filter(file=>!explicitOnly && modelPattern.test(file.path) && !excluded.test(file.path))
  const resized = [], skipped = [], unreadableModels = []
  for (const file of files) {
    const name = key(file.path)
    const basename = path.posix.basename(name)
    if (required.has(basename)) selected.add(file)
    if (explicitOnly) continue
    if (!name.endsWith('.dds') || excluded.test(name)) continue
    textures.set(name,file)
    names.set(basename,names.has(basename) ? null : file)
  }
  for (const model of models) {
    try {
      const sections = await reader.createM3SectionReader(model.bytes)()
      for (const binding of material.readM3TexturePaths(sections,budget)) {
        const name = key(binding)
        const file = textures.get(name) ?? (!name.includes('/') ? names.get(name) : undefined)
        if (file) selected.add(file)
      }
    } catch(error) {
      unreadableModels.push({path:model.path,reason:error.message})
    }
  }
  for (const file of selected) {
    try {
      const info = dds.parseDds(file.bytes)
      if (Math.max(info.width,info.height) <= limit) continue
      if (info.faces!==1 || info.layers!==1 || info.depth!==1) throw Error('DDS is not a single 2D texture')
      const drop = Math.ceil(Math.log2(Math.max(info.width,info.height)/limit))
      let bytes, method
      if (drop < info.mipLevels && info.format!=='rgba-mask') {
        const source = compressed.readCompressedDds(file.bytes)
        const levels = source.subresources.slice(drop).map((level,mipLevel)=>({...level,mipLevel}))
        const {width,height} = levels[0]
        bytes = writer.encodeCompressedDds({...source,dimensions:{width,height,depth:1},mipLevelCount:levels.length,subresources:levels})
        const checked = compressed.readCompressedDds(bytes)
        assert.equal(checked.format,source.format)
        assert.equal(checked.mipLevelCount,levels.length)
        for (const [index,level] of checked.subresources.entries()) {
          assert(Buffer.from(level.data).equals(Buffer.from(levels[index].data)))
        }
        method = 'stored-mip'
      } else if (drop < info.mipLevels && info.format==='rgba-mask') {
        const levels = []
        for(let mipLevel=drop;mipLevel<info.mipLevels;mipLevel++){
          levels.push(await dds.readDdsRgba(file.bytes,{mipLevel,layer:0,face:0,slice:0}))
        }
        bytes = writer.encodeRgbaDdsMipChain(levels)
        method = 'stored-rgba-mip'
      } else {
        const format = {DXT1:'dxt1',DXT3:'dxt3',DXT5:'dxt5','rgba-mask':'rgba8'}[info.format]
        if (!format || info.dxgiFormat!==undefined || info.premultiplied) throw Error('No suitable stored mip or compatible encoder')
        const scale = limit/Math.max(info.width,info.height)
        const image = await dds.readDdsRgba(file.bytes)
        const scaled = await raster.transformNamed('resize').apply(image,{width:Math.max(1,Math.round(info.width*scale)),height:Math.max(1,Math.round(info.height*scale))})
        bytes = writer.encodeDds(scaled,{format})
        method = 'resampled'
      }
      const checked = dds.parseDds(bytes)
      assert(Math.max(checked.width,checked.height)<=limit)
      const before = file.bytes.length
      file.bytes = bytes
      resized.push({path:file.path,from:[info.width,info.height],to:[checked.width,checked.height],method,before,after:bytes.length})
    } catch(error) {
      if (required.has(path.posix.basename(key(file.path)))) throw new Error(file.path+': '+error.message,{cause:error})
      skipped.push({path:file.path,reason:error.message})
    }
  }
  return {limit,models:models.length,referencedTextures:selected.size,resized,skipped,unreadableModels}
}
