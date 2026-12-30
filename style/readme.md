# $mol_style

Statically typed CSS style sheets. Following samples show which CSS code are generated from TS code.

## Articles

- [Продвинутый CSS-in-TS ](https://github.com/nin-jin/slides/tree/master/css-in-ts)

## BEM Block

```tree
$mol_page $mol_view
```

```typescript
$mol_style_define( $mol_page , {
	flex: {
		direction: 'column',
	},
} )
```

```css
[mol_page] {
	flex-direction: column;
}
```

## BEM Element

```tree
$mol_page $mol_view
	sub /
		<= Body $mol_scroll
}
```

```typescript
$mol_style_define( $mol_page , {
	Body: {
		overflow: 'scroll',
	},
} )
```

```css
[mol_page_body] {
	overflow: scroll;
}
```

## BEM Element of Element etc

```tree
$mol_scroll $mol_view
	sub /
		<= Strut $mol_view
$mol_page $mol_view
	sub /
		<= Body $mol_scroll
```

```typescript
$mol_style_define( $mol_page , {
	Body: {
		Strut: {
			display: 'none',
		},
	},
} )
```

```css
[mol_page_body_strut] {
	display: none;
}
```

## Nested components by class name

```tree
$mol_button $mol_view
$my_app $mol_view
```

```typescript
$mol_style_define( $my_app , {
	$mol_button: {
		cursor: 'pointer',
	},
} )
```

```css
[my_app] :where([mol_button]) {
	cursor: pointer;
}
```

## Child components by class name

```tree
$mol_list $mol_view
```

```typescript
$mol_style_define( $mol_list , {
	'>': {
		$mol_view: {
			display: 'block',
		},
	},
} )
```

```css
[mol_list] > [mol_view] {
	display: block;
}
```

Class-name keys select any matching component below the current element; `>` selects only direct children. A capitalized key names a component property and extends its BEM element path (as in the examples above).

## Attributes

```tree
$mol_link $mol_view
	attr *
		mol_link_current true
```

```typescript
$mol_style_define( $mol_link , {
	'[mol_link_current]': {
		'true': {
			color: 'black',
		},
	},
} )
```

```css
[mol_link][mol_link_current="true"] {
	color: black;
}
```

Deprecated syntax:

```typescript
$mol_style_define( $mol_link , {
	'@': {
		mol_link_current: {
			'true': {
				color: 'black',
			},
		},
	},
} )
```

## Pseudo classes

```tree
$mol_string $mol_view
```

```typescript
$mol_style_define( $mol_string , {
	':focus': {
		outline: 'none',
	},
} )
```

```css
[mol_string]:focus {
	outline: none;
}
```

## Pseudo elements

```tree
$mol_text $mol_view
```

```typescript
$mol_style_define( $mol_text , {
	'::first-line': {
		font: {
			weight: 'bolder',
		},
	},
} )
```

```css
[mol_text]::first-line {
	font-weight: bolder;
}
```

## Conditional styles

```tree
$mol_scroll $mol_view
```

```typescript
$mol_style_define( $mol_scroll , {
	'@media': {
		'print': {
			overflow: 'visible',
		},
	},
	'@container': {
		'(width > 30rem)': {
			display: 'grid',
		},
	},
	'@supports': {
		'(display: grid)': {
			display: 'grid',
		},
	},
} )
```

```css
@media print {
	[mol_scroll] {
		overflow: visible;
	}
}
@container (width > 30rem) {
	[mol_scroll] {
		display: grid;
	}
}
@supports (display: grid) {
	[mol_scroll] {
		display: grid;
	}
}
```

## Starting styles

```typescript
$mol_style_define( $my_view , {
	'@starting-style': {
		opacity: 0,
	},
} )
```

## Custom properties and nested values

```typescript
$mol_style_define( $my_view , {
	'--color-accent': 'red',
} )
```

```css
[my_view] {
	--color-accent: red;
}
```

An array of scalar values is joined with spaces (useful for CSS shorthands). An array of arrays or objects emits comma-separated values; object fields are joined with spaces, and `true` fields emit their kebab-cased name while `false` fields are omitted. For example, an array of shadow objects can express multiple `box-shadow` values.

## Theming

```tree
$mol_page $mol_view
```

```typescript
$mol_style_define( $mol_page , {
	background: $mol_theme.back,
	boxShadow: `0 0 0 1px ${ $mol_theme.line }`,
} )
```

```css
[mol_page] {
	background: var(--mol_theme_back);
	box-shadow: 0 0 0 1px var(--mol_theme_line);
}
```

## CSS Units

Use strings to define number value with suffix.

```typescript
$mol_style_define( $my_view , {
	width : '50%',
	height : '50px',
} )
```

```css
[my_view] {
	width: 50%;
	height: 50px;
}
```

## CSS Functions

`$mol_style_func` provides helpers for `calc`, `vary` (CSS `var()`), `url`, `hsla`, `rgba`, `clamp`, `scale`, `linear`, `cubic_bezier`, and `steps`. It also provides `linear_gradient`, `radial_gradient`, and filter helpers: `blur`, `brightness`, `contrast`, `drop_shadow`, `grayscale`, `hue_rotate`, `invert`, `opacity`, `sepia`, and `saturate`.

```typescript
$mol_style_define( $my_view , {
	width: $mol_style_func.calc( `100% - 1px` ),
	color: $mol_style_func.vary( '--my_view_color' ),
	background: {
		image: [
			[ $mol_style_func.linear_gradient( 'red, blue' ) ],
		],
	},
} )
```

```css
[my_view] {
	width: calc(100% - 1px);
	color: var(--my_view_color);
	background-image: linear-gradient(red, blue);
}
```

## Property groups

Related CSS properties can be expressed as nested records. Each nesting level adds a kebab-cased segment to the property name:

```typescript
$mol_style_define( $my_view , {
	flex : {
		grow : 1,
		shrink : 0,
		basis : 'auto',
	},
} )
```

```css
[my_view] {
	flex-grow: 1;
	flex-shrink: 0;
	flex-basis: auto;
}
```
