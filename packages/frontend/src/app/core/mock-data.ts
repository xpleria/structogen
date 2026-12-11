/** Demo content for the in-memory mock bridge (browser / ng serve). */

export const DEMO_DIR = '/demo/acme-models';
export const DEMO_PROJECT_FILE = `${DEMO_DIR}/structogen.json`;

export const DEMO_USER_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'User',
  type: 'object',
  description: 'An account holder.',
  required: ['id', 'name', 'email'],
  properties: {
    id: { type: 'string', format: 'uuid', description: 'Unique id.' },
    name: { type: 'string', description: 'Display name.' },
    email: { type: 'string', description: 'Contact address.' },
    age: { type: 'integer', description: 'Age in years.' },
    role: { type: 'string', enum: ['admin', 'member', 'guest'], description: 'Permission role.' },
    tags: { type: 'array', items: { type: 'string' }, description: 'Free-form labels.' },
  },
};

export const DEMO_ORDER_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Order',
  type: 'object',
  description: 'A purchase made by a user.',
  required: ['id', 'userId', 'items'],
  properties: {
    id: { type: 'string', format: 'uuid', description: 'Unique id.' },
    userId: { type: 'string', format: 'uuid', description: 'Owning user.' },
    total: { type: 'number', description: 'Order total.' },
    status: { type: 'string', enum: ['pending', 'paid', 'shipped'] },
    items: { type: 'array', items: { $ref: '#/$defs/OrderItem' }, description: 'Ordered lines.' },
  },
  $defs: {
    OrderItem: {
      type: 'object',
      description: 'One order line.',
      required: ['sku', 'quantity'],
      properties: {
        sku: { type: 'string', description: 'Stock keeping unit.' },
        quantity: { type: 'integer', description: 'Units ordered.' },
      },
    },
  },
};

export const EXAMPLE_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Example',
  type: 'object',
  description: 'Example type created with the project.',
  required: ['id'],
  properties: {
    id: { type: 'string', description: 'Identifier.' },
    label: { type: 'string', description: 'Human readable label.' },
  },
};

export type CaseStyle = 'pascal' | 'camel' | 'snake' | 'kebab';

export interface SetDef {
  name: string;
  displayName: string;
  fileExtension: string;
  options: Record<string, unknown>;
  typeMap: Record<string, string>;
  /** `{}` is replaced by the item type. */
  arrayFormat: string;
  propertyCase: CaseStyle;
  fileCase: CaseStyle;
  classTemplate: string;
  enumTemplate: string;
  header: string;
  extraTemplates?: Record<string, string>;
}

export const SET_DEFS: SetDef[] = [
  {
    name: 'csharp',
    displayName: 'C#',
    fileExtension: '.cs',
    options: { namespace: 'Generated', nullableReferenceTypes: true },
    typeMap: { string: 'string', integer: 'int', number: 'double', boolean: 'bool', any: 'object', 'string:uuid': 'Guid' },
    arrayFormat: 'List<{}>',
    propertyCase: 'pascal',
    fileCase: 'pascal',
    header: '// {{ header }}\n',
    classTemplate:
      "{% render 'header' %}namespace {{ options.namespace }};\n\n{% render 'partials/doc-comment' %}public class {{ type.names.type }}\n{\n{% for p in type.properties %}    public {{ p.type }} {{ p.identifier }} { get; set; }\n{% endfor %}}\n",
    enumTemplate:
      "{% render 'header' %}namespace {{ options.namespace }};\n\npublic enum {{ type.names.type }}\n{\n{% for v in type.values %}    {{ v.identifier }},\n{% endfor %}}\n",
    extraTemplates: { 'partials/doc-comment': '/// <summary>{{ type.description }}</summary>\n' },
  },
  {
    name: 'typescript',
    displayName: 'TypeScript',
    fileExtension: '.ts',
    options: { exportStyle: 'named', optionalAsNullable: false },
    typeMap: { string: 'string', integer: 'number', number: 'number', boolean: 'boolean', any: 'unknown' },
    arrayFormat: '{}[]',
    propertyCase: 'camel',
    fileCase: 'kebab',
    header: '// {{ header }}\n',
    classTemplate:
      "{% render 'header' %}export interface {{ type.names.type }} {\n{% for p in type.properties %}  {{ p.identifier }}: {{ p.type }};\n{% endfor %}}\n",
    enumTemplate:
      "{% render 'header' %}export enum {{ type.names.type }} {\n{% for v in type.values %}  {{ v.identifier }} = {{ v.value | quote }},\n{% endfor %}}\n",
  },
  {
    name: 'javascript',
    displayName: 'JavaScript',
    fileExtension: '.js',
    options: { module: 'esm' },
    typeMap: { string: 'string', integer: 'number', number: 'number', boolean: 'boolean', any: '*' },
    arrayFormat: 'Array<{}>',
    propertyCase: 'camel',
    fileCase: 'kebab',
    header: '// {{ header }}\n',
    classTemplate:
      "{% render 'header' %}export class {{ type.names.type }} {\n  constructor(init = {}) {\n{% for p in type.properties %}    // type: {{ p.type }}\n    this.{{ p.identifier }} = init.{{ p.identifier }};\n{% endfor %}  }\n}\n",
    enumTemplate:
      "{% render 'header' %}export const {{ type.names.type }} = Object.freeze({\n{% for v in type.values %}  {{ v.identifier }}: {{ v.value | quote }},\n{% endfor %}});\n",
  },
  {
    name: 'python',
    displayName: 'Python',
    fileExtension: '.py',
    options: { style: 'dataclass' },
    typeMap: { string: 'str', integer: 'int', number: 'float', boolean: 'bool', any: 'Any', 'string:uuid': 'UUID' },
    arrayFormat: 'list[{}]',
    propertyCase: 'snake',
    fileCase: 'snake',
    header: '# {{ header }}\n',
    classTemplate:
      "{% render 'header' %}from dataclasses import dataclass\n\n\n@dataclass\nclass {{ type.names.type }}:\n{% for p in type.properties %}    {{ p.identifier }}: {{ p.type }}\n{% endfor %}",
    enumTemplate:
      "{% render 'header' %}from enum import Enum\n\n\nclass {{ type.names.type }}(Enum):\n{% for v in type.values %}    {{ v.identifier | upcase }} = {{ v.value | quote }}\n{% endfor %}",
  },
  {
    name: 'java',
    displayName: 'Java',
    fileExtension: '.java',
    options: { package: 'com.acme.generated', records: false },
    typeMap: { string: 'String', integer: 'int', number: 'double', boolean: 'boolean', any: 'Object', 'string:uuid': 'UUID' },
    arrayFormat: 'List<{}>',
    propertyCase: 'camel',
    fileCase: 'pascal',
    header: '// {{ header }}\n',
    classTemplate:
      "{% render 'header' %}package {{ options.package }};\n\npublic class {{ type.names.type }} {\n{% for p in type.properties %}    private {{ p.type }} {{ p.identifier }};\n{% endfor %}}\n",
    enumTemplate:
      "{% render 'header' %}package {{ options.package }};\n\npublic enum {{ type.names.type }} {\n{% for v in type.values %}    {{ v.identifier | upcase }},\n{% endfor %}}\n",
  },
  {
    name: 'cpp',
    displayName: 'C++',
    fileExtension: '.hpp',
    options: { namespace: 'generated', pragmaOnce: true },
    typeMap: { string: 'std::string', integer: 'int', number: 'double', boolean: 'bool', any: 'std::any', 'integer:int64': 'std::int64_t' },
    arrayFormat: 'std::vector<{}>',
    propertyCase: 'snake',
    fileCase: 'snake',
    header: '// {{ header }}\n',
    classTemplate:
      "{% render 'header' %}#pragma once\n#include <string>\n#include <vector>\n\nnamespace {{ options.namespace }} {\n\nstruct {{ type.names.type }} {\n{% for p in type.properties %}    {{ p.type }} {{ p.identifier }};\n{% endfor %}};\n\n}\n",
    enumTemplate:
      "{% render 'header' %}#pragma once\n\nnamespace {{ options.namespace }} {\n\nenum class {{ type.names.type }} {\n{% for v in type.values %}    {{ v.identifier }},\n{% endfor %}};\n\n}\n",
  },
];

export const DEMO_HEADER_TEXT = 'Generated by Structogen. Do not edit.';

/** A user-layer override that ships with the demo, to show all three badges. */
export const DEMO_USER_LAYER: Record<string, Record<string, string>> = {
  typescript: { header: '// {{ header }}\n// Team banner (user layer)\n' },
};
