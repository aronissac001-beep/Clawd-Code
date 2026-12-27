import{D as e,kt as t,yt as n}from"./index-CHYU2p5A.js";var r={name:`texture-bit`,vertex:{header:`

        struct TextureUniforms {
            uTextureMatrix:mat3x3<f32>,
        }

        @group(2) @binding(2) var<uniform> textureUniforms : TextureUniforms;
        `,main:`
            uv = (textureUniforms.uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
            @group(2) @binding(0) var uTexture: texture_2d<f32>;
            @group(2) @binding(1) var uSampler: sampler;


        `,main:`
            outColor = textureSample(uTexture, uSampler, vUV);
        `}},i={name:`texture-bit`,vertex:{header:`
            uniform mat3 uTextureMatrix;
        `,main:`
            uv = (uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
        uniform sampler2D uTexture;


        `,main:`
            outColor = texture(uTexture, vUV);
        `}};function a(e,r){for(let n in e.attributes){let i=e.attributes[n],a=r[n];a?(i.format??=a.format,i.offset??=a.offset,i.instance??=a.instance):i.format||t(`Attribute ${n} is not present in the shader, but is present in the geometry. Unable to infer attribute details.`)}{let{buffers:t,attributes:r}=e,i={},a={};for(let e in t){let n=t[e];i[n.uid]=0,a[n.uid]=0}for(let e in r){let t=r[e];i[t.buffer.uid]+=n(t.format).stride}for(let e in r){let t=r[e];t.stride??=i[t.buffer.uid],t.start??=a[t.buffer.uid],a[t.buffer.uid]+=n(t.format).stride}}}var o=[];o[e.NONE]=void 0,o[e.DISABLED]={stencilWriteMask:0,stencilReadMask:0},o[e.RENDERING_MASK_ADD]={stencilFront:{compare:`equal`,passOp:`increment-clamp`},stencilBack:{compare:`equal`,passOp:`increment-clamp`}},o[e.RENDERING_MASK_REMOVE]={stencilFront:{compare:`equal`,passOp:`decrement-clamp`},stencilBack:{compare:`equal`,passOp:`decrement-clamp`}},o[e.MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:`equal`,passOp:`keep`},stencilBack:{compare:`equal`,passOp:`keep`}},o[e.INVERSE_MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:`not-equal`,passOp:`keep`},stencilBack:{compare:`not-equal`,passOp:`keep`}};function s(e,t,n,r,i,a){let o=n*r,s=Math.max(0,e),c=0;for(t=Math.min(t,o*i);s<t;){let e=a[c++],i=t-s;e.x=s%n,e.y=Math.floor(s/n)%r,e.z=Math.floor(s/o),e.width=n,e.height=1,e.depthOrArrayLayers=1,e.x>0||i<n?e.width=Math.min(n-e.x,i):e.y>0||i<o?e.height=Math.min(r-e.y,Math.floor(i/n)):(e.height=r,e.depthOrArrayLayers=Math.floor(i/o)),s+=e.width*e.height*e.depthOrArrayLayers}return c}export{i as a,r as i,o as n,a as r,s as t};