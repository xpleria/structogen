import { ChangeDetectionStrategy, Component } from '@angular/core';

interface Row {
  name: string;
  note: string;
}

/** Render-context variables and filters (design §4, §6). */
@Component({
  selector: 'app-cheat-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="cheat">
      <summary>Cheat-sheet: variables &amp; filters</summary>
      <div class="cheat__cols">
        <div>
          <h4>Context</h4>
          <dl>
            @for (r of context; track r.name) {
              <dt class="mono">{{ r.name }}</dt>
              <dd>{{ r.note }}</dd>
            }
          </dl>
          <h4>type (TypeView)</h4>
          <dl>
            @for (r of typeView; track r.name) {
              <dt class="mono">{{ r.name }}</dt>
              <dd>{{ r.note }}</dd>
            }
          </dl>
        </div>
        <div>
          <h4>Property (PropertyView)</h4>
          <dl>
            @for (r of propertyView; track r.name) {
              <dt class="mono">{{ r.name }}</dt>
              <dd>{{ r.note }}</dd>
            }
          </dl>
          <h4>Enum value</h4>
          <dl>
            <dt class="mono">value, identifier, isString</dt>
            <dd>Raw value, escaped identifier, string flag.</dd>
          </dl>
          <h4>Filters</h4>
          <dl>
            @for (r of filters; track r.name) {
              <dt class="mono">{{ r.name }}</dt>
              <dd>{{ r.note }}</dd>
            }
          </dl>
          <p class="muted">
            Include partials by name without extension: <code class="mono">{{ renderExample }}</code>
          </p>
        </div>
      </div>
    </details>
  `,
})
export class CheatSheet {
  protected readonly renderExample = "{% render 'header' %}";
  protected readonly context: Row[] = [
    { name: 'structogen.version', note: 'Structogen version.' },
    { name: 'set.name / displayName / fileExtension', note: 'The template set.' },
    { name: 'options.*', note: 'Merged set, target and output options.' },
    { name: 'target.name / outputDir', note: 'The current target.' },
    { name: 'schema.source / rootType', note: 'File the current type came from.' },
    { name: 'type', note: 'TypeView for for: object | enum | type.' },
    { name: 'types', note: 'All TypeViews (for: once) or of the file (for: schema).' },
    { name: 'header', note: 'Project header rendered; empty when none.' },
  ];
  protected readonly typeView: Row[] = [
    { name: 'name, kind, description', note: 'Raw name; object or enum.' },
    { name: 'isRoot, source, pointer', note: 'Origin of the type.' },
    { name: 'names.type / file', note: 'Cased per manifest naming.' },
    { name: 'names.pascal / camel / snake / kebab / constant', note: 'All case variants.' },
    { name: 'properties[]', note: 'PropertyView list.' },
    { name: 'values[]', note: 'Enum values.' },
    { name: 'imports[]', note: 'Other named types referenced (sorted, deduped).' },
  ];
  protected readonly propertyView: Row[] = [
    { name: 'name', note: 'JSON name.' },
    { name: 'identifier', note: 'Cased and escaped name.' },
    { name: 'type / baseType', note: 'Type expression with / without nullable wrapping.' },
    { name: 'typeRef', note: 'Structured TypeRef for the type filter.' },
    { name: 'required, nullable, deprecated', note: 'Flags.' },
    { name: 'isArray, isMap, isNamed', note: 'Shape flags.' },
    { name: 'description, default, format, constraints', note: 'Schema details.' },
  ];
  protected readonly filters: Row[] = [
    { name: 'pascal_case camel_case snake_case kebab_case constant_case', note: '"user id" | pascal_case → UserId' },
    { name: 'type', note: 'prop.typeRef | type → target type expression.' },
    { name: 'identifier', note: 'Escape reserved words.' },
    { name: 'indent: n', note: 'Indent all non-blank lines by n spaces.' },
    { name: 'comment: prefix', note: 'doc | comment: "/// "' },
    { name: 'quote', note: 'JSON string/number literal.' },
    { name: 'json', note: 'Compact JSON.' },
  ];
}
