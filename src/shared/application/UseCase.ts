/** Input port implemented by every use case. Controllers depend on this, not on concrete classes. */
interface UseCase<Input = void, Output = void> {
  execute(input: Input): Promise<Output>;
}

export type { UseCase };
