'use strict';

export const CANDLE_LIGHT_COLOR = 0xffc890;

export function candleFlicker(now, x, z) {
  const time = now * .001, phase = x * .79 + z * .43;
  return 1 + .044 * Math.sin(3.1 * time - phase)
    + .058 * Math.sin(7.7 * time + phase)
    + .043 * Math.sin(16.4 * time + phase * 2);
}

function flameMaterial(THREE, color, time) {
  const material = new THREE.MeshBasicMaterial({color,toneMapped:false});
  material.onBeforeCompile = shader => {
    shader.uniforms.uCandleTime = time;
    shader.vertexShader = 'uniform float uCandleTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float phase = dot(instanceMatrix[3].xz, vec2(0.79, 0.43));
      float slow = sin(uCandleTime * 3.1 - phase);
      float flutter = sin(uCandleTime * 7.7 + phase) * 0.65
        + sin(uCandleTime * 16.4 + phase * 2.0) * 0.35;
      float tip = smoothstep(-0.65, 1.0, position.y);
      transformed.x += tip * (slow * 0.17 + flutter * 0.22);
      transformed.z += tip * (slow * 0.12 - flutter * 0.13);
      transformed.y += tip * (slow * 0.14 + flutter * 0.21);`,
    );
  };
  return material;
}

export function createCandleFixtures(THREE, anchors) {
  const fixtures = new THREE.Group();
  fixtures.name = 'Kleine Kerzenleuchter';
  const time = {value:0};
  fixtures.userData.animationTime = time;
  if (!anchors.length) return fixtures;

  const transform = new THREE.Object3D();
  function part(geometry, material, pieces) {
    const mesh = new THREE.InstancedMesh(geometry, material, anchors.length * pieces.length);
    let index = 0;
    for (const {at:[x,z], y, ceiling} of anchors) {
      for (const [dx,dy,dz,sx,sy,sz] of pieces) {
        const drop = Math.max(.12, ceiling-y);
        transform.position.set(x+dx,dy === null ? y+(drop-.18)/2 : y+dy,z+dz);
        transform.scale.set(sx,sy ?? drop+.18,sz);
        transform.updateMatrix();
        mesh.setMatrixAt(index++, transform.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
    else mesh.frustumCulled = false;
    fixtures.add(mesh);
  }

  // Schale, zwei Hängestäbe und Kerze aus Wachs.
  part(new THREE.CylinderGeometry(1,1,1,8), new THREE.MeshLambertMaterial({color:0x312a23}), [
    [0,-.184,0,.153,.035,.153],
    [-.113,null,0,.009,null,.009],
    [.113,null,0,.009,null,.009],
  ]);
  part(new THREE.CylinderGeometry(1,1,1,8), new THREE.MeshLambertMaterial({
    color:0xe8d4ad, emissive:0xac5927, emissiveIntensity:.28,
  }), [[0,-.111,0,.046,.124,.046]]);
  part(new THREE.SphereGeometry(1,7,5), flameMaterial(THREE,0xec6a29,time),
    [[0,0,0,.040,.081,.034]]);
  part(new THREE.SphereGeometry(1,7,5), flameMaterial(THREE,0xffedb0,time),
    [[0,-.017,0,.030,.055,.028]]);
  return fixtures;
}
