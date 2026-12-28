import { type } from 'arktype';
import { convert, MeasureKind, type UnitsByMeasure } from 'convert';
import NaturalRegex from 'natural-regex';

import { describeNaturalRegex } from '../natural-regex-tokens.ts';
import { ensureRegularNumber, switchValue } from '../utils.ts';

// null means no requirement
type Requirement<Kind extends MeasureKind | string> = {
	limit: number | null;
	unit: Kind extends MeasureKind ? UnitsByMeasure<Kind> : null;
};

export const RegexExpression = type('string').pipe.try((source) => new RegExp(source));

export const NaturalRegexExpression = type('string')
	.pipe.try((source) => {
		try {
			const regex = NaturalRegex.from(`start, ${source}, end`);

			return {
				source,
				regex,
				display: describeNaturalRegex(source),
			};
		} catch (e) {
			if (e instanceof Function) {
				// Trust
				throw new Error(e.message, { cause: e });
			}

			throw e;
		}
	})
	.describe(
		"Une description d'un motif avec la syntaxe de natural-regex, cf https://github.com/mbasso/natural-regex/wiki/Operators,-operands-and-expressions. Par exemple, 'group uppercase letter, word, space end group minimum 2 times then <, email, >' correspond à un motif pour Prénom Nom <email>. Voir https://github.com/mbasso/natural-regex/wiki/Examples pour plus d'exemples."
	);

const comparatorsMore = {
	'>': 'gt',
	'>=': 'gte',
	'≥': 'gte',
} as const;

const comparatorsLess = {
	'<': 'lt',
	'<=': 'lte',
	'≤': 'lte',
} as const;

const comparators = {
	...comparatorsLess,
	...comparatorsMore,
} as const;

type Comparator = (typeof comparators)[keyof typeof comparators];

function flipComparator(op: 'gt' | 'gte'): 'lt' | 'lte';
function flipComparator(op: 'lt' | 'lte'): 'gt' | 'gte';
function flipComparator(op: Comparator): Comparator {
	switch (op) {
		case 'gt':
			return 'lt';
		case 'gte':
			return 'lte';
		case 'lt':
			return 'gt';
		case 'lte':
			return 'gte';
	}
}

const reg = {
	float: '(-?\\d+(?:[.,]\\d+)?(?:[eE][+-]?\\d+)?)',
	comp: '(' + Object.keys(comparators).join('|') + ')',
	compLess: '(' + Object.keys(comparatorsLess).join('|') + ')',
} as const;

function findComparator(s: string): Comparator | undefined {
	const key = s.match(reg.comp)?.[1];
	return key === undefined ? undefined : comparators[key as keyof typeof comparators];
}

type LessComparator = (typeof comparatorsLess)[keyof typeof comparatorsLess];

function findLessComparator(s: string): LessComparator | undefined {
	const key = s.match(reg.compLess)?.[1];
	return key === undefined ? undefined : comparatorsLess[key as keyof typeof comparatorsLess];
}

function findFloat(s: string): number | undefined {
	const parsed = Number.parseFloat(s.match(reg.float)?.[1]?.replace(',', '.') ?? '');

	return ensureRegularNumber(parsed, undefined);
}

type NumberRange = ({ gt?: number } | { gte?: number }) & ({ lt?: number } | { lte?: number });

const numberRangePatterns = {
	open: `((?:x\\s*)?${reg.comp}\\s*${reg.float})`,
	closed: `(${reg.float}\\s*${reg.compLess}\\s*x\\s*${reg.compLess}\\s*${reg.float})`,
	interval: `(${reg.float}\\s*[.][.]\\s*${reg.float})`,
};

export const NumberRangeLiteral = type(
	new RegExp('^' + Object.values(numberRangePatterns).join('|') + '$')
)
	.pipe.try(
		(s: string): NumberRange => {
			if (new RegExp(numberRangePatterns.open).test(s)) {
				const op = findComparator(s);
				const num = findFloat(s);
				if (!op) throw new Error(`Invalid comparator in range literal: ${s}`);
				if (num === undefined) throw new Error(`Invalid number in range literal: ${s}`);

				return { [op]: num };
			}

			if (new RegExp(numberRangePatterns.closed).test(s)) {
				const [lhs, rhs] = s.split(/\\s*x\\s*/);
				const lhsOp = findLessComparator(lhs);
				const rhsOp = findLessComparator(rhs);
				const lhsNum = findFloat(lhs);
				const rhsNum = findFloat(rhs);

				if (!lhsOp) throw new Error(`Invalid left comparator in range literal: ${s}`);
				if (!rhsOp) throw new Error(`Invalid right comparator in range literal: ${s}`);
				if (lhsNum === undefined)
					throw new Error(`Invalid left number in range literal: ${s}`);
				if (rhsNum === undefined)
					throw new Error(`Invalid right number in range literal: ${s}`);

				return {
					[lhsOp]: lhsNum,
					[flipComparator(rhsOp)]: rhsNum,
				};
			}

			if (new RegExp(numberRangePatterns.interval).test(s)) {
				const [min, max] = s.split(/\s*[.][.]\s*/);
				const minNum = findFloat(min);
				const maxNum = findFloat(max);

				if (minNum === undefined)
					throw new Error(`Invalid minimum number in range literal: ${s}`);
				if (maxNum === undefined)
					throw new Error(`Invalid maximum number in range literal: ${s}`);

				return {
					gte: minNum,
					lte: maxNum,
				};
			}

			throw new Error(`Invalid number range literal: ${s}`);
		}
	)
	.pipe((range) => {
		const max = 'lt' in range ? range.lt : 'lte' in range ? range.lte : undefined;
		const min = 'gt' in range ? range.gt : 'gte' in range ? range.gte : undefined;

		return { ...range, min, max };
	})
	.describe(
		"Un intervalle de nombres, sous les formes suivantes: '> 5', '<= 5', '5 < x ≤ 10', '5..10'. Précisément, il y a quatres formes possibles:\n- Op n (avec Op un des opérateurs >, >=, <, <=, ≥, ≤),\n- x Op n (qui est équivalent à Op n, mais permet de ne pas commencer l'expression avec un caractère '>', utile en YAML),\n- m Op x Op M (avec m et M des nombres, et Op un des opérateurs <, <=, ≤),\n- m..M (avec m et n des nombres), qui est un équivalent de m ≤ x ≤ M."
	);

// which unit to convert the main figure to, or null if the "unit" is just a count of something that doesnt need converting
const HardwareRequirementCompositeString = <
	Prop extends string,
	Kind extends MeasureKind.Data | MeasureKind.Frequency | string,
>(
	property: Prop,
	kind: Kind,
	convertTo: Kind extends MeasureKind ? UnitsByMeasure<Kind> : null
) => {
	const numberPattern = '[+-]?\\d+(?:\\.\\d+)?';
	const unitPatterns = {
		[MeasureKind.Data]: '[TGMk]?i?[Bb]',
		[MeasureKind.Frequency]: '[TGMk]?Hz',
	} as const;

	const mainUnit = typeof kind === 'string' ? kind : switchValue(kind, unitPatterns as Record<string | number, string>);
	const freqUnit = switchValue(MeasureKind.Frequency, unitPatterns as Record<string | number, string>);

	const withUnit = (groupname: string, unitpattern: string) =>
		`(?<${groupname}>${numberPattern}\\s+${unitpattern})`;

	const pattern = new RegExp(
		`^${withUnit('main', mainUnit)}?(\\s*@\\s*${withUnit('freq', freqUnit)})?$`
	);

	type UnitsOf<K extends MeasureKind | string> = K extends MeasureKind ? UnitsByMeasure<K> : null;

	return type(pattern).pipe(
		(subject: string) => {
			const match = pattern.exec(subject);

			const processGroup = <K extends MeasureKind>(
				group: string | undefined,
				convertTo: UnitsByMeasure<K> | null
			) => {
				if (!group) {
					return {
						limit: null,
						unit: convertTo as Requirement<K>['unit'],
					} satisfies Requirement<K>;
				}

				const [number, unit] = group.split(/\s+/).map((part) => part.trim());

				const amount = Number.parseFloat(number);

				const normalizeUnit = (x: number, unit: UnitsOf<K>) =>
					convertTo
						? convert(x, unit as UnitsByMeasure<K>).to(convertTo)
						: x;

				return {
					limit: normalizeUnit(amount, unit as UnitsOf<K>),
					unit: convertTo,
				};
			};

			const processFreq = processGroup as typeof processGroup<MeasureKind.Frequency>;

			return {
				[property]: processGroup(match?.groups?.main, convertTo),
				frequency: processFreq(match?.groups?.freq, 'Hz'),
			} as const;
		}
	);
};

export const HardwareRequirements = type({
	cpu: HardwareRequirementCompositeString('threads', 'threads', null).default(''),
	ram: HardwareRequirementCompositeString('capacity', MeasureKind.Data, 'GB').default(''),
	vram: HardwareRequirementCompositeString('capacity', MeasureKind.Data, 'GB').default(''),
});

if (import.meta.vitest) {
	const { describe, test, expect } = import.meta.vitest;

	describe('HardwareRequirements', () => {
		test('complex case', () => {
			const reqs = HardwareRequirements.from({
				cpu: '8 threads @ 2.1 GHz',
				ram: '4 GB @ 500 MHz',
				vram: '@ 1 GHz',
			});

			expect(reqs).toMatchObject({
				cpu: {
					frequency: {
						limit: 2100000000,
						unit: 'Hz',
					},
					threads: {
						limit: 8,
						unit: null,
					},
				},
				ram: {
					capacity: {
						limit: 4,
						unit: 'GB',
					},
					frequency: {
						limit: 500000000,
						unit: 'Hz',
					},
				},
				vram: {
					capacity: {
						limit: null,
						unit: 'GB',
					},
					frequency: {
						limit: 1000000000,
						unit: 'Hz',
					},
				},
			});
		});

		test('just a ram & threads limit', () => {
			const reqs = HardwareRequirements.from({
				cpu: '4 threads',
				ram: '4 GB',
			});

			expect(reqs).toMatchObject({
				cpu: {
					frequency: {
						limit: null,
						unit: 'Hz',
					},
					threads: {
						limit: 4,
						unit: null,
					},
				},
				ram: {
					capacity: {
						limit: 4,
						unit: 'GB',
					},
					frequency: {
						limit: null,
						unit: 'Hz',
					},
				},
				vram: {
					capacity: {
						limit: null,
						unit: 'GB',
					},
					frequency: {
						limit: null,
						unit: 'Hz',
					},
				},
			});
		});
	});
}
