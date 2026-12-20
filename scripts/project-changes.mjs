import {validProjectPath} from '../packages/protocol/project.js';

// Remote MCP supplies a patch; stdio supplies a full inspected project.
export function checkProjectChanges(previous,files,remove,room) {
  if(room==='silver-lake'&&(remove.length||Object.keys(files).some(name=>!Object.hasOwn(previous??{},name))))
    throw Error('Lake supports editing existing modules only.');
  const fixed=previous?.['old-growth.js']?['old-growth.js','layout.js']:['old-growth.js'];
  for(const name of fixed){
    if(Object.hasOwn(files,name)&&files[name]!==previous?.[name])throw Error('Cannot change fixed file: '+name);
  }
  const seen=new Set();
  for(const name of remove){
    if(!validProjectPath(name)||!Object.hasOwn(previous??{},name))throw Error('No such project file: '+name);
    if(seen.has(name))throw Error('Duplicate removal: '+name);
    if(Object.hasOwn(files,name))throw Error('Cannot write and remove: '+name);
    if(name==='scene.js'||name==='release.js'||fixed.includes(name))
      throw Error('Cannot remove required file: '+name);
    seen.add(name);
  }
  return seen;
}

export function removedFiles(previous,files) {
  return Object.keys(previous??{}).filter(name=>!Object.hasOwn(files??{},name));
}
