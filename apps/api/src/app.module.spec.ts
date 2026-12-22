import { Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';

class A {}

@Injectable()
class B {
  constructor(readonly a: A) {}
}

@Module({ providers: [A, B] })
class ProbeModule {}

it('injects constructor dependencies without explicit tokens', async () => {
  const moduleRef = await Test.createTestingModule({ imports: [ProbeModule] }).compile();
  expect(moduleRef.get(B).a).toBeInstanceOf(A);
});
